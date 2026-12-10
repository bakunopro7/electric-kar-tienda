import { decodificarCsv, parseCsv } from './csv';
import { Contexto, MAX_FILAS, leerTabla, normalizar, parseNumero, planificar, resumir } from './import-rows';
import { leerXlsx, plantillaCsv, plantillaXlsx } from './workbook';

const ctx: Contexto = {
  categorias: [{ id: 'cat-1', nombre: 'Baterías', slug: 'baterias' }],
  marcas: [{ id: 'mar-1', nombre: 'LTH', slug: 'lth' }],
  productosPorSku: new Map([['BAT-001', 'prod-1']]),
};

const plan = (matriz: unknown[][]) => planificar(leerTabla(matriz), ctx);

describe('parseCsv', () => {
  it('lee comas, comillas con comas y comillas escapadas', () => {
    expect(parseCsv('Nombre,SKU\n"Foco, H4","A-1"\n"Dice ""hola""",B-2\n')).toEqual([
      ['Nombre', 'SKU'],
      ['Foco, H4', 'A-1'],
      ['Dice "hola"', 'B-2'],
    ]);
  });

  it('detecta el punto y coma de Excel en español y quita el BOM', () => {
    expect(parseCsv('﻿Nombre;SKU;Precio\r\nFoco;A-1;1499,50\r\n')).toEqual([
      ['Nombre', 'SKU', 'Precio'],
      ['Foco', 'A-1', '1499,50'],
    ]);
  });
});

describe('decodificarCsv', () => {
  it('lee UTF-8 tal cual', () => {
    expect(decodificarCsv(Buffer.from('Categoría;Baterías', 'utf8'))).toBe('Categoría;Baterías');
  });

  it('lee el CSV de Excel en Windows (Windows-1252) sin perder acentos', () => {
    expect(decodificarCsv(Buffer.from('Categoría;Baterías;Señal', 'latin1'))).toBe('Categoría;Baterías;Señal');
  });
});

describe('parseNumero', () => {
  it.each([
    ['1499', 1499],
    ['$1,499.00', 1499],
    ['1499,50', 1499.5],
    ['1.499,50', 1499.5],
    ['1,499', 1499],
    ['0', 0],
  ])('%s → %s', (texto, esperado) => expect(parseNumero(texto)).toBe(esperado));

  it.each(['abc', '', '12-3', '1.2.3'])('rechaza "%s"', (texto) => expect(parseNumero(texto)).toBeNull());
});

describe('leerTabla', () => {
  it('reconoce encabezados con acentos, mayúsculas y sinónimos', () => {
    const t = leerTabla([['NOMBRE', 'Sku', 'Categoría', 'Stock', 'Código de barras', 'Notas'], ['Foco', 'A-1', '', '5', '', 'x']]);
    expect(t.campos).toEqual(['nombre', 'sku', 'categoria', 'existencias', 'codigoBarras']);
    expect(t.ignorados).toEqual(['Notas']);
    expect(t.filas[0]).toEqual({ fila: 2, valores: { nombre: 'Foco', sku: 'A-1', categoria: '', existencias: '5', codigoBarras: '' } });
  });

  it('salta filas vacías y conserva el número de fila de Excel', () => {
    const t = leerTabla([['Nombre', 'SKU'], [], ['Foco', 'A-1'], ['', ''], ['Faro', 'A-2']]);
    expect(t.filas.map((f) => f.fila)).toEqual([3, 5]);
  });

  it('rechaza archivos con más filas que el máximo', () => {
    const filas = Array.from({ length: MAX_FILAS + 1 }, (_, i) => ['Foco', `A-${i}`]);
    expect(leerTabla([['Nombre', 'SKU'], ...filas]).error).toContain(`el máximo por carga es ${MAX_FILAS}`);
  });

  it.each([
    [[], 'El archivo está vacío.'],
    [[['Nombre', 'Precio'], ['Foco', '10']], 'Falta la columna SKU'],
    [[['Nombre', 'SKU']], 'solo tiene encabezados'],
    [[['SKU', 'sku'], ['a', 'b']], 'está repetida'],
  ])('rechaza el archivo completo: %#', (matriz, mensaje) => {
    expect(leerTabla(matriz as unknown[][]).error).toContain(mensaje);
  });
});

describe('planificar', () => {
  it('crea un producto nuevo como borrador y resuelve categoría y marca por nombre', () => {
    const [f] = plan([
      ['Nombre', 'SKU', 'Precio', 'Categoría', 'Marca', 'Existencias', 'Etiquetas', 'Imágenes'],
      ['Batería 70Ah', 'BAT-070', '$2,499.00', 'baterias', 'lth', 12, '12v, agm', 'https://x.mx/a.jpg https://x.mx/b.jpg'],
    ]);
    expect(f.accion).toBe('crear');
    expect(f.datos).toEqual({
      sku: 'BAT-070',
      nombre: 'Batería 70Ah',
      precio: 2499,
      categoriaId: 'cat-1',
      marcaId: 'mar-1',
      existencias: 12,
      estado: 'BORRADOR',
      etiquetas: ['12v', 'agm'],
      imagenes: ['https://x.mx/a.jpg', 'https://x.mx/b.jpg'],
    });
  });

  it('actualiza por SKU (sin distinguir mayúsculas) y solo las celdas con valor', () => {
    const [f] = plan([['SKU', 'Nombre', 'Precio', 'Existencias', 'Estado'], ['bat-001', '', '1599.999', '', '']]);
    expect(f.accion).toBe('actualizar');
    expect(f.productoId).toBe('prod-1');
    expect(f.datos).toEqual({ sku: 'bat-001', precio: 1600 });
  });

  it('respeta el estado que diga el archivo', () => {
    const [f] = plan([['Nombre', 'SKU', 'Precio', 'Estado'], ['Foco', 'A-1', '10', 'Publicado']]);
    expect(f.datos?.estado).toBe('PUBLICADO');
  });

  it('marca error si la categoría o la marca no existen, sin crearlas', () => {
    const [f] = plan([['Nombre', 'SKU', 'Precio', 'Categoría', 'Marca'], ['Foco', 'A-1', '10', 'Iluminacion', 'Osram']]);
    expect(f.accion).toBe('error');
    expect(f.datos).toBeUndefined();
    expect(f.errores).toEqual([
      'La categoría "Iluminacion" no existe. Créala en Categorías o corrige el nombre.',
      'La marca "Osram" no existe. Créala en Marcas o corrige el nombre.',
    ]);
  });

  it('exige nombre y precio en productos nuevos y valida números', () => {
    const filas = plan([
      ['Nombre', 'SKU', 'Precio', 'Existencias', 'Estado', 'Imágenes'],
      ['', 'N-1', '', '', '', ''],
      ['Foco', 'N-2', 'gratis', '2.5', 'activo', 'foto.jpg'],
      ['Foco', '', '10', '', '', ''],
    ]);
    expect(filas[0].errores).toEqual([
      'Falta el nombre (obligatorio para productos nuevos).',
      'Falta el precio (obligatorio para productos nuevos).',
    ]);
    expect(filas[1].errores).toHaveLength(4);
    expect(filas[2].errores[0]).toContain('El SKU es obligatorio');
  });

  it('detecta SKU repetido dentro del mismo archivo', () => {
    const filas = plan([['Nombre', 'SKU', 'Precio'], ['Foco', 'A-1', '10'], ['Faro', 'a-1', '20']]);
    expect(filas[0].accion).toBe('crear');
    expect(filas[1].errores).toEqual(['El SKU está repetido en el archivo (ya aparece en la fila 2).']);
  });

  it('resume cuántas filas se crean, actualizan o fallan', () => {
    const p = plan([['Nombre', 'SKU', 'Precio'], ['Foco', 'A-1', '10'], ['', 'BAT-001', '20'], ['', 'A-3', '']]);
    expect(resumir(p)).toEqual({ total: 3, crear: 1, actualizar: 1, errores: 1 });
  });
});

describe('plantilla', () => {
  it('normalizar quita acentos y signos', () => {
    expect(normalizar('Código de barras')).toBe('codigodebarras');
  });

  it('el .xlsx de plantilla se lee y su fila de ejemplo es válida', async () => {
    const matriz = await leerXlsx(await plantillaXlsx());
    const tabla = leerTabla(matriz);
    expect(tabla.error).toBeUndefined();
    expect(tabla.ignorados).toEqual([]);
    expect(tabla.campos).toHaveLength(15);
    const [f] = planificar(tabla, ctx);
    expect(f.errores).toEqual([]);
    expect(f.accion).toBe('crear');
    expect(f.datos).toMatchObject({ sku: 'BAT-045', precio: 1499, existencias: 30, categoriaId: 'cat-1', marcaId: 'mar-1' });
  });

  it('el .csv de plantilla produce el mismo plan', () => {
    const [f] = planificar(leerTabla(parseCsv(plantillaCsv())), ctx);
    expect(f.errores).toEqual([]);
    expect(f.datos).toMatchObject({ sku: 'BAT-045', precio: 1499, estado: 'BORRADOR' });
  });
});
