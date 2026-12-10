import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AdminService, ImportacionResultado } from '@core/admin.service';
import { ImportarProductosComponent } from './importar-productos.component';

const PREVIA: ImportacionResultado = {
  aplicado: false,
  resumen: { total: 3, crear: 1, actualizar: 1, errores: 1 },
  columnasIgnoradas: ['Notas'],
  filas: [
    { fila: 2, sku: 'A-1', nombre: 'Foco', accion: 'crear', errores: [] },
    { fila: 3, sku: 'BAT-001', nombre: '', accion: 'actualizar', errores: [] },
    { fila: 4, sku: 'A-3', nombre: 'Faro', accion: 'error', errores: ['La marca "Osram" no existe.'] },
  ],
};

function evento(file: File): Event {
  return { target: { files: [file], value: 'x' } } as unknown as Event;
}

async function montar() {
  await TestBed.configureTestingModule({
    imports: [ImportarProductosComponent],
    providers: [provideHttpClient(), provideHttpClientTesting()],
  }).compileComponents();
  const fixture = TestBed.createComponent(ImportarProductosComponent);
  fixture.detectChanges();
  return {
    fixture,
    cmp: fixture.componentInstance,
    admin: TestBed.inject(AdminService),
    el: fixture.nativeElement as HTMLElement,
  };
}

describe('ImportarProductosComponent', () => {
  it('al elegir un archivo pide la vista previa sin guardar y muestra el resumen', async () => {
    const { fixture, cmp, admin, el } = await montar();
    const importar = vi.spyOn(admin, 'importarProductos').mockReturnValue(of(PREVIA));
    const file = new File(['x'], 'productos.xlsx');

    cmp.elegir(evento(file));
    fixture.detectChanges();

    expect(importar).toHaveBeenCalledWith(file, false);
    expect(el.textContent).toContain('Vista previa');
    expect(el.textContent).toContain('Importar 2 productos');
    expect(el.textContent).toContain('La marca "Osram" no existe.');
    expect(el.textContent).toContain('Notas');
  });

  it('al confirmar reenvía el archivo, avisa a la lista y muestra el resultado', async () => {
    const { fixture, cmp, admin, el } = await montar();
    const file = new File(['x'], 'productos.csv');
    const importar = vi
      .spyOn(admin, 'importarProductos')
      .mockReturnValueOnce(of(PREVIA))
      .mockReturnValueOnce(of({ ...PREVIA, aplicado: true }));
    const importado = vi.fn();
    cmp.importado.subscribe(importado);

    cmp.elegir(evento(file));
    cmp.confirmar();
    fixture.detectChanges();

    expect(importar).toHaveBeenLastCalledWith(file, true);
    expect(importado).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Importación terminada');
  });

  it('rechaza formatos no admitidos sin llamar a la API', async () => {
    const { cmp, admin } = await montar();
    const importar = vi.spyOn(admin, 'importarProductos');
    cmp.elegir(evento(new File(['x'], 'productos.pdf')));
    expect(importar).not.toHaveBeenCalled();
    expect(cmp.error()).toContain('.xlsx o .csv');
  });

  it('muestra el mensaje de la API y no deja confirmar si el archivo es inválido', async () => {
    const { cmp, admin } = await montar();
    vi.spyOn(admin, 'importarProductos').mockReturnValue(
      throwError(() => ({ status: 400, error: { message: 'Falta la columna SKU.' } })),
    );
    cmp.elegir(evento(new File(['x'], 'malo.csv')));
    expect(cmp.error()).toBe('Falta la columna SKU.');
    expect(cmp.resultado()).toBeNull();
    expect(cmp.aImportar()).toBe(0);
  });

  it('explica cuando la sesión expiró', async () => {
    const { cmp, admin } = await montar();
    vi.spyOn(admin, 'importarProductos').mockReturnValue(throwError(() => ({ status: 401, error: { message: 'Unauthorized' } })));
    cmp.elegir(evento(new File(['x'], 'p.csv')));
    expect(cmp.error()).toContain('Tu sesión expiró');
  });
});
