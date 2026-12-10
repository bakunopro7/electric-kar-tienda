/**
 * Convierte los bytes de un CSV en texto. Excel en Windows guarda "CSV
 * (delimitado por comas)" en Windows-1252, no en UTF-8: si los bytes no son
 * UTF-8 válido se leen con esa codificación, para no perder acentos ni eñes.
 */
export function decodificarCsv(buffer: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

/**
 * Lector de CSV sin dependencias. Acepta comillas dobles (con "" como escape),
 * saltos de línea dentro de comillas, BOM de UTF-8 y detecta el separador:
 * Excel en español exporta con punto y coma, no con coma.
 */
export function parseCsv(texto: string): string[][] {
  const contenido = texto.replace(/^﻿/, '');
  const separador = detectarSeparador(contenido);

  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = '';
  let entreComillas = false;

  for (let i = 0; i < contenido.length; i++) {
    const c = contenido[i];
    if (entreComillas) {
      if (c === '"') {
        if (contenido[i + 1] === '"') {
          celda += '"';
          i++;
        } else {
          entreComillas = false;
        }
      } else {
        celda += c;
      }
    } else if (c === '"') {
      entreComillas = true;
    } else if (c === separador) {
      fila.push(celda);
      celda = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && contenido[i + 1] === '\n') i++;
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = '';
    } else {
      celda += c;
    }
  }
  if (celda !== '' || fila.length > 0) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas;
}

/** El separador es el candidato que más aparece en la primera línea (fuera de comillas). */
function detectarSeparador(contenido: string): string {
  const primeraLinea = contenido.split(/\r?\n/, 1)[0] ?? '';
  const sinComillas = primeraLinea.replace(/"[^"]*"/g, '');
  let mejor = ',';
  let max = -1;
  for (const candidato of [',', ';', '\t']) {
    const n = sinComillas.split(candidato).length - 1;
    if (n > max) {
      max = n;
      mejor = candidato;
    }
  }
  return mejor;
}
