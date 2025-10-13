// ShellPage = layout principale (header + split-pane + menu + router-outlet)
// Qui definiamo il menù inline per massima robustezza.
// - contentId deve combaciare tra <ion-menu> e il contenitore contenuti.
// - Items del menù definiti qui (Dashboard, Lista, Nuova).
// - Logout via metodo (nessuna rotta “fantasma”).

import { Component, inject } from '@angular/core';
import { CommonModule, NgFor } from '@angular/common';
import {
  IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonMenuButton,
  IonSplitPane, IonMenu, IonContent, IonList, IonMenuToggle, IonItem, IonIcon, IonLabel
} from '@ionic/angular/standalone';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';

type MenuItem = { label: string; path: string; icon?: string };

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    // Angular
    CommonModule, NgFor, RouterLink, RouterLinkActive,
    // Ionic
    IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonMenuButton,
    IonSplitPane, IonMenu, IonContent, IonList, IonMenuToggle, IonItem, IonIcon, IonLabel,
    // Router outlet
    RouterOutlet,
  ],
  templateUrl: './shell.page.html',
  styleUrls: ['./shell.page.scss'],
})
export class ShellPage {
  private auth = inject(AuthService);
  private router = inject(Router);

  // 🔖 Voci del menù (rotta + icona)
  items: MenuItem[] = [
    { label: 'Dashboard',            path: '/diagnostics',      icon: 'home' },
    { label: 'Lista prenotazioni',   path: '/reservations',     icon: 'list' },
    { label: 'Nuova prenotazione',   path: '/reservations/new', icon: 'add-circle' },
  ];

  constructor() {
    console.log('🧭 [Shell] menu items:', this.items);
  }

  onLogout() {
    console.log('🔐 [Shell] logout()');
    this.auth.logout();
    this.router.navigate(['/login'], { queryParams: { redirect: '/diagnostics' } });
  }
}
