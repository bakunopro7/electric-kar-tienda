import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { ProductsService } from '../products.service';
import { parseCsv } from './csv';
import { DatosProducto, FilaPlan, leerTabla, planificar, resumir } from './import-rows';
import { leerXlsx } from './workbook';

export interface ArchivoImportacion {
  originalname: string;
  buffer: Buffer;
}

export interface ResultadoImportacion {
  /** false = vista previa; true = los cambios ya se guardaron. */
  aplicado: boolean;
  resumen: { total: number; crear: number; actualizar: number; errores: number };
  /** Encabezados del archivo que no se reconocieron y se ignoraron. */
  columnasIgnoradas: string[];
  filas: Pick<FilaPlan, 'fila' | 'sku' | 'nombre' | 'accion' | 'errores'>[];
}

@Injectable()
export class ProductImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
  ) {}

  /**
   * Analiza el archivo y, si `confirmar` es true, guarda las filas válidas.
   * Las filas con error nunca se importan; el resto sí, aunque haya errores.
   */
  async importar(archivo: ArchivoImportacion, confirmar: boolean): Promise<ResultadoImportacion> {
    const tabla = leerTabla(await this.leerMatriz(archivo));
    if (tabla.error) throw new BadRequestException(tabla.error);

    // El SKU es único pero distingue mayúsculas en la base; buscamos también sus
    // variantes para que "bat-001" actualice a "BAT-001" en vez de duplicarlo.
    const skus = [
      ...new Set(
        tabla.filas
          .map((f) => f.valores.sku ?? '')
          .filter(Boolean)
          .flatMap((sku) => [sku, sku.toUpperCase(), sku.toLowerCase()]),
      ),
    ];
    const [categorias, marcas, productos] = await Promise.all([
      this.prisma.categoria.findMany({ select: { id: true, nombre: true, slug: true } }),
      this.prisma.marca.findMany({ select: { id: true, nombre: true, slug: true } }),
      this.prisma.producto.findMany({
        where: { sku: { in: skus } },
        select: { id: true, sku: true },
      }),
    ]);

    const plan = planificar(tabla, {
      categorias,
      marcas,
      productosPorSku: new Map(productos.map((p): [string, string] => [p.sku, p.id])),
    });

    if (confirmar) await this.aplicar(plan);

    return {
      aplicado: confirmar,
      resumen: resumir(plan),
      columnasIgnoradas: tabla.ignorados,
      filas: plan.map(({ fila, sku, nombre, accion, errores }) => ({ fila, sku, nombre, accion, errores })),
    };
  }

  /**
   * Guarda fila por fila con el mismo servicio que usa el panel, para que cada
   * producto pase por las mismas reglas y quede indexado en el buscador. Si una
   * fila falla al guardar, se marca como error y las demás continúan.
   */
  private async aplicar(plan: FilaPlan[]): Promise<void> {
    for (const fila of plan) {
      if (fila.accion === 'error' || !fila.datos) continue;
      try {
        if (fila.accion === 'crear') {
          await this.products.create(fila.datos as unknown as CreateProductDto);
        } else {
          // El SKU identifica al producto: no se reescribe al actualizar.
          const cambios: Partial<DatosProducto> = { ...fila.datos };
          delete cambios.sku;
          await this.products.update(fila.productoId!, cambios as unknown as UpdateProductDto);
        }
      } catch (error) {
        fila.accion = 'error';
        fila.errores = [error instanceof Error ? error.message : 'No se pudo guardar el producto.'];
      }
    }
  }

  private async leerMatriz(archivo: ArchivoImportacion): Promise<unknown[][]> {
    const nombre = archivo.originalname.toLowerCase();
    try {
      if (nombre.endsWith('.xlsx')) return await leerXlsx(archivo.buffer);
      if (nombre.endsWith('.csv')) return parseCsv(archivo.buffer.toString('utf8'));
    } catch {
      throw new BadRequestException('No se pudo leer el archivo. Verifica que no esté dañado.');
    }
    throw new BadRequestException('Formato no admitido. Sube un archivo .xlsx o .csv.');
  }
}
