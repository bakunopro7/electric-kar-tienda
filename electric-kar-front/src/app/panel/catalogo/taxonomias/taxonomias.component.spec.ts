import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AdminService, Taxonomia, TaxonomiaTipo } from '@core/admin.service';
import { slugify } from './slug';
import { TaxonomiasComponent } from './taxonomias.component';

const BATERIAS: Taxonomia = { id: 'c1', nombre: 'Baterías', slug: 'baterias', descripcion: 'Acumuladores' };

async function montar(tipo: TaxonomiaTipo, lista: Taxonomia[] = [BATERIAS]) {
  await TestBed.configureTestingModule({
    imports: [TaxonomiasComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { snapshot: { data: { tipo } } } },
    ],
  }).compileComponents();

  const admin = TestBed.inject(AdminService);
  vi.spyOn(admin, 'taxonomias').mockReturnValue(of(lista));
  const fixture = TestBed.createComponent(TaxonomiasComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return { fixture, admin, cmp: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
}

describe('slugify', () => {
  it('quita acentos, espacios y símbolos', () => {
    expect(slugify('Iluminación LED')).toBe('iluminacion-led');
    expect(slugify('  Audio & Estéreo  ')).toBe('audio-estereo');
  });
});

describe('TaxonomiasComponent', () => {
  it('lista las categorías de la API con su descripción', async () => {
    const { el, admin } = await montar('categorias');
    expect(admin.taxonomias).toHaveBeenCalledWith('categorias');
    expect(el.querySelector('h2')?.textContent).toContain('Categorías');
    expect(el.querySelector('tbody')?.textContent).toContain('Baterías');
    expect(el.querySelector('thead')?.textContent).toContain('Descripción');
  });

  it('en marcas no muestra descripción ni la envía al crear', async () => {
    const { fixture, cmp, el, admin } = await montar('marcas', []);
    const crear = vi.spyOn(admin, 'crearTaxonomia').mockReturnValue(of({ id: 'm1', nombre: 'LTH', slug: 'lth' }));
    expect(el.textContent).toContain('Aún no hay marcas');

    cmp.nuevo();
    cmp.cambiarNombre('LTH');
    cmp.guardar();
    fixture.detectChanges();

    expect(crear).toHaveBeenCalledWith('marcas', { nombre: 'LTH', slug: 'lth' });
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('deriva el slug del nombre hasta que el usuario lo edita', async () => {
    const { cmp } = await montar('categorias');
    cmp.nuevo();
    cmp.cambiarNombre('Iluminación LED');
    expect(cmp.form.slug).toBe('iluminacion-led');

    cmp.cambiarSlug('luces');
    cmp.cambiarNombre('Iluminación LED y faros');
    expect(cmp.form.slug).toBe('luces');
  });

  it('al editar conserva el slug y envía un PATCH', async () => {
    const { cmp, admin } = await montar('categorias');
    const actualizar = vi.spyOn(admin, 'actualizarTaxonomia').mockReturnValue(of(BATERIAS));

    cmp.editar(BATERIAS);
    cmp.cambiarNombre('Baterías y acumuladores');
    cmp.guardar();

    expect(actualizar).toHaveBeenCalledWith('categorias', 'c1', {
      nombre: 'Baterías y acumuladores',
      slug: 'baterias',
      descripcion: 'Acumuladores',
    });
    expect(cmp.formAbierto()).toBe(false);
  });

  it('muestra el mensaje de la API cuando el nombre o slug ya existe', async () => {
    const { cmp, admin } = await montar('categorias');
    vi.spyOn(admin, 'crearTaxonomia').mockReturnValue(
      throwError(() => ({ error: { message: 'Ya existe una categoría con ese nombre o slug' } })),
    );

    cmp.nuevo();
    cmp.cambiarNombre('Baterías');
    cmp.guardar();

    expect(cmp.error()).toBe('Ya existe una categoría con ese nombre o slug');
    expect(cmp.formAbierto()).toBe(true);
  });

  it('no llama a la API si el nombre está vacío', async () => {
    const { cmp, admin } = await montar('categorias');
    const crear = vi.spyOn(admin, 'crearTaxonomia');
    cmp.nuevo();
    cmp.guardar();
    expect(crear).not.toHaveBeenCalled();
    expect(cmp.error()).toContain('al menos 2 caracteres');
  });

  it('pide confirmación antes de eliminar', async () => {
    const { fixture, cmp, el, admin } = await montar('categorias');
    const eliminar = vi.spyOn(admin, 'eliminarTaxonomia').mockReturnValue(of({ deleted: true }));

    cmp.porEliminar.set('c1');
    fixture.detectChanges();
    expect(el.querySelector('tbody')?.textContent).toContain('quedan sin categoría');
    expect(eliminar).not.toHaveBeenCalled();

    cmp.eliminar(BATERIAS);
    expect(eliminar).toHaveBeenCalledWith('categorias', 'c1');
    expect(cmp.porEliminar()).toBeNull();
  });
});
