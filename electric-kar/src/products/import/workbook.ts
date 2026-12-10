import { Workbook } from 'exceljs';
import { PLANTILLA } from './import-rows';

/** Lee la primera hoja de un .xlsx como matriz de celdas (fila 1 = índice 0). */
export async function leerXlsx(buffer: Buffer): Promise<unknown[][]> {
  const libro = new Workbook();
  // exceljs tipa `load` con el Buffer antiguo de Node; el contenido es el mismo.
  await libro.xlsx.load(buffer as unknown as Parameters<typeof libro.xlsx.load>[0]);
  const hoja = libro.worksheets[0];
  if (!hoja) return [];

  const matriz: unknown[][] = [];
  hoja.eachRow({ includeEmpty: true }, (fila, numero) => {
    const celdas: unknown[] = [];
    for (let col = 1; col <= hoja.columnCount; col++) {
      celdas.push(fila.getCell(col).value);
    }
    matriz[numero - 1] = celdas;
  });
  // `eachRow` puede dejar huecos; los rellenamos para que los índices sean números de fila.
  for (let i = 0; i < matriz.length; i++) matriz[i] ??= [];
  return matriz;
}

/** Plantilla .xlsx con encabezados, una fila de ejemplo y una hoja de instrucciones. */
export async function plantillaXlsx(): Promise<Buffer> {
  const libro = new Workbook();
  const hoja = libro.addWorksheet('Productos');
  hoja.columns = PLANTILLA.map((c) => ({ header: c.encabezado, width: c.ancho }));
  hoja.addRow(PLANTILLA.map((c) => c.ejemplo));
  hoja.getRow(1).font = { bold: true };
  hoja.views = [{ state: 'frozen', ySplit: 1 }];

  const ayuda = libro.addWorksheet('Instrucciones');
  ayuda.getColumn(1).width = 100;
  [
    'Cómo llenar la plantilla',
    '',
    '1. Cada fila de la hoja "Productos" es un producto. Borra la fila de ejemplo.',
    '2. Obligatorios para productos nuevos: Nombre, SKU y Precio.',
    '3. Si el SKU ya existe, ese producto se actualiza. Una celda vacía no cambia el dato que ya tenía.',
    '4. Categoría y Marca deben existir ya en el panel; se escriben por nombre.',
    '5. Estado: Borrador, Publicado o Programado. Los productos nuevos sin estado entran como Borrador.',
    '6. Etiquetas separadas por coma. Imágenes: direcciones web completas (https://…), separadas por espacio.',
    '7. Los precios incluyen IVA.',
    '8. Máximo 1000 productos y 5 MB por archivo.',
  ].forEach((linea, i) => {
    ayuda.addRow([linea]);
    if (i === 0) ayuda.getRow(1).font = { bold: true, size: 14 };
  });

  return Buffer.from((await libro.xlsx.writeBuffer()) as ArrayBuffer);
}

/** La misma plantilla como CSV (con BOM para que Excel respete los acentos). */
export function plantillaCsv(): string {
  const escapar = (v: string | number) => {
    const t = String(v);
    return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const filas = [PLANTILLA.map((c) => c.encabezado), PLANTILLA.map((c) => c.ejemplo)];
  return '﻿' + filas.map((f) => f.map(escapar).join(',')).join('\r\n') + '\r\n';
}
