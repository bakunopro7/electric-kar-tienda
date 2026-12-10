import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { ActividadAdmin, AdminService } from '@core/admin.service';

@Component({
  selector: 'ek-admin-auditoria',
  imports: [DatePipe],
  template: `
    <h2 class="ek-panel-titulo">Registro de actividad</h2>
    <p class="mt-1 text-sm text-texto-suave">Bitácora de acciones del personal (últimas 200).</p>

    <div class="card mt-4 overflow-x-auto">
      @if (loading()) { <p class="text-sm text-texto-suave" role="status">Cargando…</p> }
      @else if (actividades().length === 0) { <p class="text-sm text-texto-suave">Sin actividad registrada todavía.</p> }
      @else {
        <table class="ek-tabla">
          <thead class="text-left text-texto-suave"><tr class="border-b border-borde"><th class="py-2">Tipo</th><th>Descripción</th><th>Usuario</th><th>IP</th><th>Fecha</th></tr></thead>
          <tbody>
            @for (a of actividades(); track a.id) {
              <tr class="border-b border-borde">
                <td class="py-2.5"><span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="color(a.tipo)">{{ a.tipo }}</span></td>
                <td>{{ a.descripcion }}</td>
                <td class="text-texto-suave">{{ a.usuario?.nombre || '—' }}</td>
                <td class="font-mono text-xs">{{ a.ip || '—' }}</td>
                <td class="whitespace-nowrap text-texto-suave">{{ a.fecha | date: 'short' }}</td>
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class AuditoriaComponent {
  private readonly admin = inject(AdminService);
  readonly actividades = signal<ActividadAdmin[]>([]);
  readonly loading = signal(true);

  constructor() {
    this.admin.auditoria().subscribe({
      next: (l) => { this.actividades.set(l); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  color(tipo: string) {
    switch (tipo) {
      case 'FISCAL': return 'bg-azul-700/10 text-marca';
      case 'ELIMINAR': return 'bg-peligro/15 text-peligro';
      case 'ACCESO': return 'bg-exito/15 text-exito';
      default: return 'bg-superficie-2';
    }
  }
}
