import { ConflictException } from '@nestjs/common';
import { ProductImportService } from './product-import.service';

/** CSV mínimo: una fila que crea, una que actualiza y una que crea pero fallará al guardar. */
const CSV = ['Nombre,SKU,Precio', 'Foco,NEW-1,10', ',OLD-1,20', 'Faro,NEW-2,30'].join('\n');

function montar() {
  const prisma = {
    categoria: { findMany: jest.fn().mockResolvedValue([]) },
    marca: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'prod-1', sku: 'Old-1' }]),
  };
  const products = {
    create: jest.fn().mockImplementation((dto: { sku: string }) =>
      dto.sku === 'NEW-2'
        ? Promise.reject(new ConflictException('Ya existe un producto con ese SKU'))
        : Promise.resolve({ id: 'x' }),
    ),
    update: jest.fn().mockResolvedValue({ id: 'prod-1' }),
  };
  const service = new ProductImportService(prisma as never, products as never);
  const archivo = { originalname: 'productos.csv', buffer: Buffer.from(CSV) };
  return { service, prisma, products, archivo };
}

describe('ProductImportService', () => {
  it('la vista previa no guarda nada', async () => {
    const { service, products, archivo } = montar();

    const r = await service.importar(archivo, false);

    expect(r.aplicado).toBe(false);
    expect(r.resumen).toEqual({ total: 3, crear: 2, actualizar: 1, errores: 0 });
    expect(products.create).not.toHaveBeenCalled();
    expect(products.update).not.toHaveBeenCalled();
  });

  it('busca los SKU existentes en minúsculas', async () => {
    const { service, prisma, archivo } = montar();
    await service.importar(archivo, false);
    expect(prisma.$queryRaw.mock.calls[0][1]).toEqual(['new-1', 'old-1', 'new-2']);
  });

  it('al confirmar crea y actualiza; el SKU no se reescribe al actualizar', async () => {
    const { service, products, archivo } = montar();

    await service.importar(archivo, true);

    expect(products.create).toHaveBeenCalledWith({ sku: 'NEW-1', nombre: 'Foco', precio: 10, estado: 'BORRADOR' });
    expect(products.update).toHaveBeenCalledWith('prod-1', { precio: 20 });
  });

  it('si una fila falla al guardar, se reporta como error y las demás continúan', async () => {
    const { service, products, archivo } = montar();

    const r = await service.importar(archivo, true);

    expect(products.create).toHaveBeenCalledTimes(2);
    expect(products.update).toHaveBeenCalledTimes(1);
    expect(r.resumen).toEqual({ total: 3, crear: 1, actualizar: 1, errores: 1 });
    expect(r.filas[2]).toMatchObject({ fila: 4, accion: 'error', errores: ['Ya existe un producto con ese SKU'] });
  });

  it('rechaza formatos que no son .xlsx ni .csv', async () => {
    const { service } = montar();
    await expect(service.importar({ originalname: 'x.pdf', buffer: Buffer.from('x') }, false)).rejects.toThrow(
      'Formato no admitido',
    );
  });
});
