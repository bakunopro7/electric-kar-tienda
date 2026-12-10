import { INestApplication } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const request = require('supertest');
import { PrismaService } from '../../src/prisma/prisma.service';
import { createTestApp } from './helpers/app';
import { generateToken } from './helpers/auth';
import { truncateAll } from './helpers/db';
import { seedBaseline } from './helpers/seed';

/**
 * Archivo con las tres situaciones posibles:
 *  - NEW-1  → SKU nuevo, válido            → se crea como BORRADOR
 *  - tst-a  → SKU existente (otra caja)    → se actualiza precio y existencias
 *  - NEW-2  → marca inexistente            → error, no se importa
 */
const CSV = [
  'Nombre;SKU;Precio;Categoría;Marca;Existencias',
  'Foco H4;NEW-1;"1.499,50";Test Cat;Test Marca;7',
  ';tst-a;150;;;99',
  'Faro LED;NEW-2;300;Test Cat;Marca Fantasma;1',
].join('\r\n');

describe('Importación de productos (functional)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;

  const subir = (confirmar: boolean, contenido = CSV, nombre = 'productos.csv') =>
    request(app.getHttpServer())
      .post(`/api/products/import${confirmar ? '?confirmar=true' : ''}`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from(contenido, 'utf8'), nombre);

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await truncateAll(prisma);
    const { staff } = await seedBaseline(prisma);
    token = generateToken(app, { sub: staff.id, correo: staff.correo, tipo: 'usuario', rol: 'ADMIN' });
  });

  it('sin confirmar devuelve la vista previa y no escribe en la base', async () => {
    const res = await subir(false);

    expect(res.status).toBe(201);
    expect(res.body.aplicado).toBe(false);
    expect(res.body.resumen).toEqual({ total: 3, crear: 1, actualizar: 1, errores: 1 });
    expect(res.body.filas.map((f: { fila: number; accion: string }) => [f.fila, f.accion])).toEqual([
      [2, 'crear'],
      [3, 'actualizar'],
      [4, 'error'],
    ]);
    expect(res.body.filas[2].errores[0]).toContain('La marca "Marca Fantasma" no existe');

    expect(await prisma.producto.count()).toBe(2);
    const a = await prisma.producto.findUnique({ where: { sku: 'TST-A' } });
    expect(Number(a!.precio)).toBe(100);
  });

  it('con confirmar crea, actualiza por SKU y omite las filas con error', async () => {
    const res = await subir(true);

    expect(res.status).toBe(201);
    expect(res.body.aplicado).toBe(true);
    expect(res.body.resumen).toEqual({ total: 3, crear: 1, actualizar: 1, errores: 1 });

    const nuevo = await prisma.producto.findUnique({
      where: { sku: 'NEW-1' },
      include: { categoria: true, marca: true },
    });
    expect(nuevo).toMatchObject({ nombre: 'Foco H4', existencias: 7, estado: 'BORRADOR' });
    expect(Number(nuevo!.precio)).toBe(1499.5);
    expect(nuevo!.categoria?.nombre).toBe('Test Cat');
    expect(nuevo!.marca?.nombre).toBe('Test Marca');

    // Existente: cambia lo que trae el archivo y conserva nombre, SKU y estado.
    const actualizado = await prisma.producto.findUnique({ where: { sku: 'TST-A' } });
    expect(actualizado).toMatchObject({ nombre: 'Prod A', existencias: 99, estado: 'PUBLICADO' });
    expect(Number(actualizado!.precio)).toBe(150);

    expect(await prisma.producto.findUnique({ where: { sku: 'NEW-2' } })).toBeNull();
    expect(await prisma.producto.count()).toBe(3);
  });

  it('encuentra el SKU aunque cambien las mayúsculas, sin crear un duplicado', async () => {
    await prisma.producto.create({ data: { nombre: 'Mixto', sku: 'Mix-Ab1', precio: 10 } });

    const res = await subir(true, 'SKU,Precio\nMIX-AB1,25\nmix-ab1,30\n');

    expect(res.body.resumen).toEqual({ total: 2, crear: 0, actualizar: 1, errores: 1 });
    expect(res.body.filas[1].errores[0]).toContain('repetido en el archivo');
    const mixtos = await prisma.producto.findMany({ where: { nombre: 'Mixto' } });
    expect(mixtos).toHaveLength(1);
    expect(mixtos[0].sku).toBe('Mix-Ab1');
    expect(Number(mixtos[0].precio)).toBe(25);
  });

  it('lee un CSV guardado por Excel en Windows-1252 (acentos en encabezados y datos)', async () => {
    await prisma.categoria.create({ data: { nombre: 'Baterías', slug: 'baterias' } });
    const bytes = Buffer.from('Nombre;SKU;Precio;Categoría\r\nBatería Señal;W-1;100;Baterías\r\n', 'latin1');

    const res = await request(app.getHttpServer())
      .post('/api/products/import?confirmar=true')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', bytes, 'excel.csv');

    expect(res.body.columnasIgnoradas).toEqual([]);
    expect(res.body.resumen).toEqual({ total: 1, crear: 1, actualizar: 0, errores: 0 });
    const p = await prisma.producto.findUnique({ where: { sku: 'W-1' }, include: { categoria: true } });
    expect(p!.nombre).toBe('Batería Señal');
    expect(p!.categoria?.nombre).toBe('Baterías');
  });

  it('rechaza un archivo sin columna SKU o con formato no admitido', async () => {
    const sinSku = await subir(false, 'Nombre,Precio\nFoco,10\n');
    expect(sinSku.status).toBe(400);
    expect(sinSku.body.message).toContain('Falta la columna SKU');

    const pdf = await subir(false, 'x', 'productos.pdf');
    expect(pdf.status).toBe(400);
    expect(pdf.body.message).toContain('.xlsx o .csv');
  });

  it('la plantilla .xlsx se puede volver a subir tal cual', async () => {
    const plantilla = await request(app.getHttpServer())
      .get('/api/products/import/plantilla')
      .set('Authorization', `Bearer ${token}`)
      .responseType('blob');
    expect(plantilla.status).toBe(200);
    expect(plantilla.headers['content-type']).toContain('spreadsheetml');

    // La fila de ejemplo usa "Baterías" y "LTH", que no existen en esta base de prueba.
    const res = await request(app.getHttpServer())
      .post('/api/products/import')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', plantilla.body as Buffer, 'plantilla-productos.xlsx');
    expect(res.status).toBe(201);
    expect(res.body.columnasIgnoradas).toEqual([]);
    expect(res.body.resumen).toEqual({ total: 1, crear: 0, actualizar: 0, errores: 1 });
    expect(res.body.filas[0].sku).toBe('BAT-045');
  });

  it('exige sesión de personal con rol ADMIN o SUPER', async () => {
    const sinToken = await request(app.getHttpServer())
      .post('/api/products/import')
      .attach('file', Buffer.from(CSV), 'productos.csv');
    expect(sinToken.status).toBe(401);

    const vendedor = await prisma.usuario.create({
      data: { nombre: 'Vendedor', correo: 'vendedor@test.mx', password: 'x', rol: 'VENDEDOR' },
    });
    const res = await request(app.getHttpServer())
      .post('/api/products/import?confirmar=true')
      .set('Authorization', `Bearer ${generateToken(app, { sub: vendedor.id, correo: vendedor.correo, tipo: 'usuario', rol: 'VENDEDOR' })}`)
      .attach('file', Buffer.from(CSV), 'productos.csv');
    expect(res.status).toBe(403);
    expect(await prisma.producto.count()).toBe(2);
  });
});
