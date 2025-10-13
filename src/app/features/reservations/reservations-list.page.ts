// src/app/features/reservations/reservations-list.page.ts
// Lista Prenotazioni (Admin) — filtri rapidi + ricerca + refresher.
// ATTENZIONE: questo file NON deve contenere HTML. Il template è esterno.

import { Component, computed, inject, signal } from '@angular/core';
import { NgFor, NgIf, DatePipe, AsyncPipe } from '@angular/common';
import {
  IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem,
  IonLabel, IonBadge, IonButtons, IonButton, IonIcon, IonRefresher,
  IonRefresherContent, IonSearchbar, IonSegment, IonSegmentButton
} from '@ionic/angular/standalone';
import { RouterLink } from '@angular/router';

import {
  ReservationsApi,
  Reservation,
  ReservationStatus
} from '../../core/reservations/reservations.service';

import { addDays, fmtDate, todayISO } from '../../shared/utils.date';

@Component({
  standalone: true,
  selector: 'app-reservations-list',
  templateUrl: './reservations-list.page.html', // 👈 Template esterno
  imports: [
    // Angular
    NgFor, NgIf, DatePipe, AsyncPipe, RouterLink,
    // Ionic
    IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem,
    IonLabel, IonBadge, IonButtons, IonButton, IonIcon, IonRefresher,
    IonRefresherContent, IonSearchbar, IonSegment, IonSegmentButton
  ],
})
export class ReservationsListPage {
  private api = inject(ReservationsApi);

  // Stato filtri (signals)
  rangePreset = signal<'today' | '7d' | 'all'>('today');
  status = signal<ReservationStatus | 'all'>('all');
  q = signal<string>('');

  // Derivati (range in formato YYYY-MM-DD)
  from = computed(() => {
    const p = this.rangePreset();
    if (p === 'today') return todayISO();
    if (p === '7d') return fmtDate(addDays(new Date(), -7));
    return undefined;
  });
  to = computed(() => {
    const p = this.rangePreset();
    if (p === 'today') return fmtDate(new Date());
    if (p === '7d') return fmtDate(new Date());
    return undefined;
  });

  // Dati
  loading = signal(false);
  error = signal<string | null>(null);
  rows = signal<Reservation[]>([]);

  // UI helper — colore badge per stato
  getStatusColor(s: ReservationStatus) {
    switch (s) {
      case 'pending': return 'warning';
      case 'accepted': return 'success';
      case 'rejected': return 'danger';
      case 'cancelled': return 'medium';
      default: return 'medium';
    }
  }

  ionViewWillEnter() {
    // carica appena entri nella pagina
    this.load();
  }

  async load(ev?: CustomEvent) {
    this.loading.set(true);
    this.error.set(null);
    try {
      const params = {
        from: this.from(),
        to: this.to(),
        status: this.status(),
        q: this.q().trim() || undefined,
      };
      console.log('[ReservationsList] list params →', params);
      const data = await this.api.list(params).toPromise();
      this.rows.set(Array.isArray(data) ? data : []);
      console.log('[ReservationsList] rows:', this.rows().length);
    } catch (e: any) {
      console.error('[ReservationsList] load error:', e);
      this.error.set(e?.message ?? 'Errore durante il caricamento');
    } finally {
      this.loading.set(false);
      if (ev) (ev.target as any)?.complete?.(); // completa eventuale refresher
    }
  }

  onPresetChange(ev: CustomEvent) {
    this.rangePreset.set((ev.detail as any).value || 'today');
    this.load();
  }
  onStatusChange(ev: CustomEvent) {
    this.status.set((ev.detail as any).value || 'all');
    this.load();
  }
  onSearchChange(ev: CustomEvent) {
    this.q.set((ev.detail as any).value || '');
    this.load(); // debounce semplice: ricarico subito
  }

  clearSearch() {
    if (this.q()) {
      this.q.set('');
      this.load();
    }
  }

  trackById(_i: number, r: Reservation) { return r.id; }
}
