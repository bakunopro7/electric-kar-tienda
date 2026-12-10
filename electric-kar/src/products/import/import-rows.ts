/**
 * Lógica pura de la importación de productos: interpreta la tabla del archivo,
 * valida cada fila y decide si crea, actualiza o se rechaza. No toca la base
 * de datos, así que se prueba sin infraestructura.
 */

/**
 * Tope por archivo. Cada fila se guarda y se indexa una por una dentro de la
 * misma petición HTTP; con 1000 la carga termina con margen antes de los
 * tiempos de espera habituales de un proxy (60 s).
 */
export const MAX_FILAS = 1000;

export type EstadoImportable = 'BORRADOR' | 'PUBLICADO' | 'PROGRAMADO';

/** Campos de producto que se pueden cargar desde el archivo. */
export interface DatosProducto {
  nombre?: string;
  sku: string;
  precio?: number;
  precioComparativo?: number;
  costo?: number;
  existencias?: number;
  codigoBarras?: string;
  descripcion?: string;
  descripcionCorta?: string;
  claveProdSat?: string;
  estado?: EstadoImportable;
  etiquetas?: string[];
  imagenes?: string[];
  categoriaId?: string;
  marcaId?: string;
}

export type Accion = 'crear' | 'actualizar' | 'error';

export interface FilaPlan {
  /** Número de fila tal como se ve en Excel (la 1 son los encabezados). */
  fila: number;
  sku: string;
  nombre: string;
  accion: Accion;
  errores: string[];
  /** Solo en filas válidas. */
  datos?: DatosProducto;
  /** Id del producto existente, cuando la acción es actualizar. */
  productoId?: string;
}

export interface Referencia {
  id: string;
  nombre: string;
  slug: string;
}

export interface Contexto {
  categorias: Referencia[];
  marcas: Referencia[];
  /** SKU existente (tal cual está guardado) → id del producto. Se compara sin distinguir mayúsculas. */
  productosPorSku: Map<string, string>;
}

type Campo =
  | 'nombre'
  | 'sku'
  | 'precio'
  | 'precioComparativo'
  | 'costo'
  | 'existencias'
  | 'categoria'
  | 'marca'
  | 'codigoBarras'
  | 'descripcion'
  | 'descripcionCorta'
  | 'claveProdSat'
  | 'estado'
  | 'etiquetas'
  | 'imagenes';

/** Encabezados aceptados (ya normalizados) para cada campo. */
const ENCABEZADOS: Record<string, Campo> = {
  nombre: 'nombre',
  producto: 'nombre',
  sku: 'sku',
  precio: 'precio',
  preciocomparativo: 'precioComparativo',
  precioanterior: 'precioComparativo',
  costo: 'costo',
  existencias: 'existencias',
  stock: 'existencias',
  inventario: 'existencias',
  categoria: 'categoria',
  marca: 'marca',
  codigodebarras: 'codigoBarras',
  codigobarras: 'codigoBarras',
  descripcion: 'descripcion',
  descripcioncorta: 'descripcionCorta',
  clavesat: 'claveProdSat',
  claveprodsat: 'claveProdSat',
  estado: 'estado',
  etiquetas: 'etiquetas',
  imagenes: 'imagenes',
};

/** Columnas de la plantilla, en orden, con una fila de ejemplo. */
export const PLANTILLA: { encabezado: string; ejemplo: string | number; ancho: number }[] = [
  { encabezado: 'Nombre', ejemplo: 'Batería Calcio 12V 45Ah', ancho: 34 },
  { encabezado: 'SKU', ejemplo: 'BAT-045', ancho: 14 },
  { encabezado: 'Precio', ejemplo: 1499, ancho: 12 },
  { encabezado: 'Categoría', ejemplo: 'Baterías', ancho: 18 },
  { encabezado: 'Marca', ejemplo: 'LTH', ancho: 14 },
  { encabezado: 'Existencias', ejemplo: 30, ancho: 12 },
  { encabezado: 'Descripción corta', ejemplo: 'Batería libre de mantenimiento', ancho: 34 },
  { encabezado: 'Descripción', ejemplo: 'Batería de calcio para autos compactos. 12 meses de garantía.', ancho: 50 },
  { encabezado: 'Precio comparativo', ejemplo: 1799, ancho: 18 },
  { encabezado: 'Costo', ejemplo: 950, ancho: 12 },
  { encabezado: 'Código de barras', ejemplo: '7501234567890', ancho: 18 },
  { encabezado: 'Clave SAT', ejemplo: '26111700', ancho: 12 },
  { encabezado: 'Estado', ejemplo: 'Borrador', ancho: 12 },
  { encabezado: 'Etiquetas', ejemplo: '12v, calcio', ancho: 20 },
  { encabezado: 'Imágenes', ejemplo: 'https://ejemplo.com/bateria.jpg', ancho: 36 },
];

/** Minúsculas, sin acentos ni signos: "Código de barras" → "codigodebarras". */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/** Convierte cualquier valor de celda (Excel o CSV) en texto recortado. */
export function celdaATexto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'string') return valor.trim();
  if (typeof valor === 'number') return Number.isFinite(valor) ? String(valor) : '';
  if (typeof valor === 'boolean') return valor ? 'si' : 'no';
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === 'object') {
    const v = valor as {
      text?: unknown;
      result?: unknown;
      richText?: { text?: string }[];
    };
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text ?? '').join('').trim();
    if (v.result !== undefined) return celdaATexto(v.result);
    if (v.text !== undefined) return celdaATexto(v.text);
  }
  return '';
}

/**
 * Interpreta un importe escrito a mano: "$1,499.00", "1499,50", "1.499,50".
 * Devuelve null si no es un número.
 */
export function parseNumero(texto: string): number | null {
  let t = texto.replace(/[$\s]|mxn/gi, '');
  if (t === '') return null;
  const coma = t.lastIndexOf(',');
  const punto = t.lastIndexOf('.');
  if (coma !== -1 && punto !== -1) {
    // El separador que aparece al final es el decimal; el otro, de miles.
    t = coma > punto ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (coma !== -1) {
    // Solo coma: decimal si deja 1 o 2 dígitos al final ("1499,5"); si no, miles ("1,499").
    t = /,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  }
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

export interface TablaLeida {
  /** Campos reconocidos en los encabezados. */
  campos: Campo[];
  /** Encabezados que no corresponden a ningún campo (se ignoran y se avisan). */
  ignorados: string[];
  filas: { fila: number; valores: Partial<Record<Campo, string>> }[];
  /** Error que impide procesar el archivo completo. */
  error?: string;
}

/** Convierte la matriz cruda (primera fila = encabezados) en filas por campo. */
export function leerTabla(matriz: unknown[][]): TablaLeida {
  const vacia = (fila: unknown[] | undefined) => !fila || fila.every((c) => celdaATexto(c) === '');
  const inicio = matriz.findIndex((f) => !vacia(f));
  if (inicio === -1) {
    return { campos: [], ignorados: [], filas: [], error: 'El archivo está vacío.' };
  }

  const columnas: (Campo | null)[] = [];
  const ignorados: string[] = [];
  for (const celda of matriz[inicio]) {
    const texto = celdaATexto(celda);
    const campo = ENCABEZADOS[normalizar(texto)] ?? null;
    if (campo && columnas.includes(campo)) {
      return { campos: [], ignorados: [], filas: [], error: `La columna "${texto}" está repetida.` };
    }
    if (!campo && texto) ignorados.push(texto);
    columnas.push(campo);
  }

  const campos = columnas.filter((c): c is Campo => c !== null);
  if (!campos.includes('sku')) {
    return {
      campos,
      ignorados,
      filas: [],
      error: 'Falta la columna SKU. Descarga la plantilla para ver los encabezados esperados.',
    };
  }

  const filas: TablaLeida['filas'] = [];
  for (let i = inicio + 1; i < matriz.length; i++) {
    if (vacia(matriz[i])) continue;
    const valores: Partial<Record<Campo, string>> = {};
    columnas.forEach((campo, col) => {
      if (campo) valores[campo] = celdaATexto(matriz[i][col]);
    });
    filas.push({ fila: i + 1, valores });
  }

  if (filas.length === 0) {
    return { campos, ignorados, filas, error: 'El archivo solo tiene encabezados, sin productos.' };
  }
  if (filas.length > MAX_FILAS) {
    return {
      campos,
      ignorados,
      filas: [],
      error: `El archivo tiene ${filas.length} productos; el máximo por carga es ${MAX_FILAS}. Divídelo en varios archivos.`,
    };
  }
  return { campos, ignorados, filas };
}

const ESTADOS: Record<string, EstadoImportable> = {
  borrador: 'BORRADOR',
  publicado: 'PUBLICADO',
  programado: 'PROGRAMADO',
};

function indexar(lista: Referencia[]): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const r of lista) {
    mapa.set(normalizar(r.nombre), r.id);
    mapa.set(normalizar(r.slug), r.id);
  }
  return mapa;
}

function lista(texto: string, separadores: RegExp): string[] {
  return texto
    .split(separadores)
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * Valida cada fila y decide su acción:
 * - SKU nuevo → crear (exige nombre y precio; entra como BORRADOR si no dice otra cosa).
 * - SKU existente → actualizar solo las celdas con valor (una celda vacía no borra nada).
 * - Cualquier dato inválido, o categoría/marca inexistente → error; la fila no se importa.
 */
export function planificar(tabla: TablaLeida, ctx: Contexto): FilaPlan[] {
  const categorias = indexar(ctx.categorias);
  const marcas = indexar(ctx.marcas);
  const existentes = new Map<string, string>();
  for (const [sku, id] of ctx.productosPorSku) existentes.set(sku.toLowerCase(), id);
  const vistos = new Map<string, number>();

  return tabla.filas.map(({ fila, valores: v }) => {
    const errores: string[] = [];
    const sku = v.sku ?? '';
    const nombre = v.nombre ?? '';
    const datos: DatosProducto = { sku };

    if (sku.length < 2 || sku.length > 60) {
      errores.push('El SKU es obligatorio y debe tener entre 2 y 60 caracteres.');
    } else {
      const previo = vistos.get(sku.toLowerCase());
      if (previo) errores.push(`El SKU está repetido en el archivo (ya aparece en la fila ${previo}).`);
      else vistos.set(sku.toLowerCase(), fila);
    }

    const productoId = existentes.get(sku.toLowerCase());
    const esNuevo = !productoId;

    if (nombre) {
      if (nombre.length < 2 || nombre.length > 150) errores.push('El nombre debe tener entre 2 y 150 caracteres.');
      else datos.nombre = nombre;
    } else if (esNuevo) {
      errores.push('Falta el nombre (obligatorio para productos nuevos).');
    }

    const importe = (campo: 'precio' | 'precioComparativo' | 'costo', etiqueta: string) => {
      const texto = v[campo];
      if (!texto) return;
      const n = parseNumero(texto);
      if (n === null || n < 0) errores.push(`${etiqueta} no es un número válido: "${texto}".`);
      else datos[campo] = Math.round(n * 100) / 100;
    };
    importe('precio', 'El precio');
    importe('precioComparativo', 'El precio comparativo');
    importe('costo', 'El costo');
    if (esNuevo && !v.precio) errores.push('Falta el precio (obligatorio para productos nuevos).');

    if (v.existencias) {
      const n = parseNumero(v.existencias);
      if (n === null || n < 0 || !Number.isInteger(n)) {
        errores.push(`Las existencias deben ser un número entero: "${v.existencias}".`);
      } else {
        datos.existencias = n;
      }
    }

    if (v.categoria) {
      const id = categorias.get(normalizar(v.categoria));
      if (id) datos.categoriaId = id;
      else errores.push(`La categoría "${v.categoria}" no existe. Créala en Categorías o corrige el nombre.`);
    }
    if (v.marca) {
      const id = marcas.get(normalizar(v.marca));
      if (id) datos.marcaId = id;
      else errores.push(`La marca "${v.marca}" no existe. Créala en Marcas o corrige el nombre.`);
    }

    const texto = (campo: 'codigoBarras' | 'descripcion' | 'descripcionCorta' | 'claveProdSat', etiqueta: string, max: number) => {
      const valor = v[campo];
      if (!valor) return;
      if (valor.length > max) errores.push(`${etiqueta} supera los ${max} caracteres.`);
      else datos[campo] = valor;
    };
    texto('codigoBarras', 'El código de barras', 20);
    texto('descripcion', 'La descripción', 4000);
    texto('descripcionCorta', 'La descripción corta', 200);
    texto('claveProdSat', 'La clave SAT', 20);

    if (v.estado) {
      const estado = ESTADOS[normalizar(v.estado)];
      if (estado) datos.estado = estado;
      else errores.push(`Estado no válido: "${v.estado}". Usa Borrador, Publicado o Programado.`);
    } else if (esNuevo) {
      datos.estado = 'BORRADOR';
    }

    if (v.etiquetas) {
      const etiquetas = lista(v.etiquetas, /[,;|]/);
      if (etiquetas.some((e) => e.length > 100)) errores.push('Cada etiqueta puede tener hasta 100 caracteres.');
      else datos.etiquetas = etiquetas;
    }
    if (v.imagenes) {
      const imagenes = lista(v.imagenes, /[\s,;|]+/);
      if (imagenes.some((u) => !/^https?:\/\//i.test(u) || u.length > 512)) {
        errores.push('Las imágenes deben ser direcciones web completas (https://…).');
      } else {
        datos.imagenes = imagenes;
      }
    }

    if (errores.length > 0) return { fila, sku, nombre, accion: 'error' as const, errores };
    return {
      fila,
      sku,
      nombre,
      accion: esNuevo ? ('crear' as const) : ('actualizar' as const),
      errores,
      datos,
      productoId,
    };
  });
}

export function resumir(plan: FilaPlan[]) {
  return {
    total: plan.length,
    crear: plan.filter((f) => f.accion === 'crear').length,
    actualizar: plan.filter((f) => f.accion === 'actualizar').length,
    errores: plan.filter((f) => f.accion === 'error').length,
  };
}
