import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter } from 'rxjs';
import { AdminAuthService, Rol } from '@core/admin-auth.service';
import { ThemeService } from '@core/theme.service';
import { IconComponent, IconName } from '@shared/icon.component';

interface MenuItem {
  label: string;
  path: string;
  icon: IconName;
  roles?: Rol[]; // sin roles = visible para todos
  exact?: boolean;
}

interface MenuGrupo {
  /** Vacío = sin encabezado (el Dashboard va solo, arriba). */
  titulo: string;
  items: MenuItem[];
}

@Component({
  selector: 'ek-admin-layout',
  host: { '(document:keydown.escape)': 'menuAbierto.set(false)' },
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
  template: `
    <a href="#ek-panel-contenido" class="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-ek focus:bg-voltaje focus:px-4 focus:py-2 focus:font-semibold focus:text-navy-950">
      Saltar al contenido
    </a>

    <div class="flex min-h-screen bg-fondo">
      <!-- Fondo oscuro detrás del menú en móvil -->
      @if (menuAbierto()) {
        <button type="button" class="fixed inset-0 z-30 bg-navy-950/70 md:hidden" aria-label="Cerrar menú" (click)="menuAbierto.set(false)"></button>
      }

      <!-- BARRA LATERAL: fija en escritorio, cajón deslizable en móvil -->
      <aside id="ek-panel-menu"
             class="fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col bg-navy-950 text-white transition-transform duration-300 md:sticky md:top-0 md:h-screen md:w-64 md:translate-x-0"
             [class.-translate-x-full]="!menuAbierto()">
        <div class="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <span class="grid h-10 w-10 -skew-x-6 place-items-center rounded-ek-md bg-voltaje text-navy-950">
            <ek-icon name="bolt" class="h-6 w-6" />
          </span>
          <div class="leading-none">
            <div class="ek-titular whitespace-nowrap text-xl">electrick<span class="text-voltaje">-Kar</span></div>
            <span class="mt-1 block text-xs font-semibold uppercase tracking-widest text-white/60">Panel</span>
          </div>
          <button type="button" class="ek-icon-btn ml-auto text-white hover:bg-white/10 md:hidden" aria-label="Cerrar menú" (click)="menuAbierto.set(false)">
            <ek-icon name="x" class="h-5 w-5" />
          </button>
        </div>

        <nav aria-label="Secciones del panel" class="flex-1 overflow-y-auto px-3 py-4">
          @for (g of grupos(); track g.titulo) {
            <div class="mb-4">
              @if (g.titulo) {
                <h2 class="mb-1.5 px-3 font-sans text-[11px] font-bold uppercase tracking-widest text-white/55">{{ g.titulo }}</h2>
              }
              <ul class="space-y-0.5">
                @for (item of g.items; track item.path) {
                  <li>
                    <a [routerLink]="item.path" routerLinkActive="ek-nav-activa" ariaCurrentWhenActive="page"
                       [routerLinkActiveOptions]="{ exact: !!item.exact }" class="ek-nav" (click)="menuAbierto.set(false)">
                      <ek-icon [name]="item.icon" />
                      {{ item.label }}
                    </a>
                  </li>
                }
              </ul>
            </div>
          }
        </nav>

        <div class="space-y-0.5 border-t border-white/10 p-3">
          <a routerLink="/admin/perfil" routerLinkActive="ek-nav-activa" ariaCurrentWhenActive="page" class="ek-nav" (click)="menuAbierto.set(false)">
            <ek-icon name="user" /> Mi perfil
          </a>
          <a routerLink="/" class="ek-nav"><ek-icon name="cart" /> Ver tienda</a>
        </div>
      </aside>

      <!-- CONTENIDO -->
      <div class="flex min-w-0 flex-1 flex-col">
        <header class="sticky top-0 z-20 flex items-center gap-3 border-b border-borde bg-superficie px-4 py-2.5 sm:px-6">
          <button type="button" class="ek-icon-btn border border-borde md:hidden" aria-controls="ek-panel-menu"
                  [attr.aria-expanded]="menuAbierto()" aria-label="Abrir menú" (click)="menuAbierto.set(true)">
            <ek-icon name="menu" class="h-5 w-5" />
          </button>

          <!-- Ruta actual: el título grande lo pone cada vista -->
          <h1 class="flex min-w-0 items-center gap-1.5 font-sans text-sm font-semibold">
            @if (actual().grupo) {
              <span class="hidden text-texto-suave sm:inline">{{ actual().grupo }}</span>
              <ek-icon name="chevron" class="hidden h-3.5 w-3.5 text-texto-tenue sm:inline-flex" />
            }
            <span class="truncate">{{ actual().label }}</span>
          </h1>

          <div class="ml-auto flex items-center gap-1 sm:gap-2">
            <div class="hidden text-right sm:block">
              <div class="text-sm font-semibold leading-tight">{{ auth.usuario()?.nombre }}</div>
              <div class="text-xs text-texto-suave">{{ auth.usuario()?.correo }}</div>
            </div>
            <span class="ek-badge bg-azul-700 text-white">{{ rolLabel() }}</span>
            <button type="button" (click)="theme.toggle()" class="ek-icon-btn" [attr.aria-label]="theme.isDark() ? 'Modo claro' : 'Modo oscuro'">
              <ek-icon [name]="theme.isDark() ? 'sun' : 'moon'" class="h-5 w-5" />
            </button>
            <button type="button" (click)="logout()" class="ek-icon-btn hover:bg-peligro/10 hover:text-peligro" aria-label="Cerrar sesión">
              <ek-icon name="logout" class="h-5 w-5" />
            </button>
          </div>
        </header>

        <main id="ek-panel-contenido" tabindex="-1" class="ek-panel-vista flex-1 p-4 outline-none sm:p-6">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class AdminLayoutComponent {
  protected readonly auth = inject(AdminAuthService);
  protected readonly theme = inject(ThemeService);
  private readonly router = inject(Router);

  /** Menú móvil (cajón). En escritorio la barra lateral siempre está visible. */
  protected readonly menuAbierto = signal(false);

  /**
   * Navegación agrupada por tarea, no por orden de creación: lo que se usa a
   * diario (ventas, catálogo) va arriba; lo administrativo, al final.
   */
  private readonly menu: MenuGrupo[] = [
    { titulo: '', items: [{ label: 'Dashboard', path: '/admin', icon: 'grid', exact: true }] },
    {
      titulo: 'Ventas',
      items: [
        { label: 'Pedidos', path: '/admin/pedidos', icon: 'cart', roles: ['SUPER', 'ADMIN', 'VENDEDOR'] },
        { label: 'Clientes', path: '/admin/clientes', icon: 'users', roles: ['SUPER', 'ADMIN', 'VENDEDOR', 'CONTADOR'] },
        { label: 'Cupones', path: '/admin/cupones', icon: 'tag', roles: ['SUPER', 'ADMIN'] },
      ],
    },
    {
      titulo: 'Catálogo',
      items: [
        { label: 'Productos', path: '/admin/productos', icon: 'box', roles: ['SUPER', 'ADMIN', 'VENDEDOR'] },
        { label: 'Categorías', path: '/admin/categorias', icon: 'layers', roles: ['SUPER', 'ADMIN'] },
        { label: 'Marcas', path: '/admin/marcas', icon: 'badge', roles: ['SUPER', 'ADMIN'] },
      ],
    },
    {
      titulo: 'Finanzas',
      items: [
        { label: 'Facturación (CFDI)', path: '/admin/cfdi', icon: 'receipt', roles: ['SUPER', 'ADMIN', 'CONTADOR'] },
        { label: 'Reportes', path: '/admin/reportes', icon: 'chart' },
      ],
    },
    {
      titulo: 'Sitio',
      items: [
        { label: 'Menú de la tienda', path: '/admin/menu', icon: 'menu', roles: ['SUPER', 'ADMIN'] },
        { label: 'Integraciones', path: '/admin/integraciones', icon: 'plug', roles: ['SUPER', 'ADMIN'] },
      ],
    },
    {
      titulo: 'Seguridad',
      items: [
        { label: 'Centro de control', path: '/admin/control', icon: 'shield', roles: ['SUPER'] },
        { label: 'Usuarios y permisos', path: '/admin/usuarios', icon: 'key', roles: ['SUPER'] },
        { label: 'Sesiones', path: '/admin/sesiones', icon: 'lock', roles: ['SUPER'] },
        { label: 'Auditoría', path: '/admin/auditoria', icon: 'list', roles: ['SUPER'] },
      ],
    },
  ];

  /** Grupos con solo los enlaces que el rol puede ver; los grupos vacíos se omiten. */
  readonly grupos = computed(() =>
    this.menu
      .map((g) => ({ ...g, items: g.items.filter((m) => !m.roles || this.auth.hasRole(...m.roles)) }))
      .filter((g) => g.items.length > 0),
  );

  private readonly url = signal(this.router.url);

  /** Sección actual, para el título del encabezado. */
  readonly actual = computed(() => {
    const url = this.url().split('?')[0];
    if (url.startsWith('/admin/perfil')) return { label: 'Mi perfil', grupo: '' };
    for (const g of this.menu) {
      for (const item of g.items) {
        if (item.exact ? url === item.path : url.startsWith(item.path)) {
          return { label: item.label, grupo: g.titulo };
        }
      }
    }
    return { label: 'Administración', grupo: '' };
  });

  constructor() {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => this.url.set(e.urlAfterRedirects));
  }

  private readonly roles: Record<Rol, string> = {
    SUPER: 'Super admin',
    ADMIN: 'Administrador',
    VENDEDOR: 'Vendedor',
    CONTADOR: 'Contador',
  };
  readonly rolLabel = computed(() => {
    const r = this.auth.rol();
    return r ? this.roles[r] : '';
  });

  logout() {
    this.auth.logout();
    this.router.navigateByUrl('/admin/login');
  }
}
