// src/app/features/reservations/reservations-list.page.ts
// Lista Prenotazioni (Admin) — filtri rapidi + ricerca + refresher.
// ATTENZIONE: nessun HTML qui (template esterno). Commenti lunghi per “perché”.

import { Component, computed, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { NgFor, NgIf, DatePipe, AsyncPipe } from '@angular/common';

import {
  IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonLabel,
  IonBadge, IonButtons, IonButton, IonIcon, IonRefresher, IonRefresherContent,
  IonSearchbar, IonSegment, IonSegmentButton,
} from '@ionic/angular/standalone';
import { Router, RouterLink, NavigationEnd } from '@angular/router';

// === INIZIO MODIFICA — imports Modal/Toast + firstValueFrom ===
import { ModalController, ToastController } from '@ionic/angular';
import { StatusActionModalComponent } from './_components/status-action.modal';
import { filter, map, distinctUntilChanged, Subscription, firstValueFrom } from 'rxjs';
// === FINE MODIFICA ===

import {
  ReservationsApi,
  Reservation,
  ReservationStatus,
} from '../../core/reservations/reservations.service';

import { addDays, fmtDate, todayISO } from '../../shared/utils.date';

@Component({
  standalone: true,
  selector: 'app-reservations-list',
  templateUrl: './reservations-list.page.html',
  imports: [
    // Angular
    NgFor, NgIf, DatePipe, AsyncPipe, RouterLink,
    // Ionic
    IonHeader, IonToolbar, IonTitle, IonContent,
    IonList, IonItem, IonLabel, IonBadge, IonButtons, IonButton, IonIcon,
    IonRefresher, IonRefresherContent, IonSearchbar, IonSegment, IonSegmentButton,
  ],
  providers: [ModalController, ToastController], // modal + toast locali
})
export class ReservationsListPage implements OnInit, OnDestroy {
  private api = inject(ReservationsApi);
  private router = inject(Router);
  private sub?: Subscription;

  // === INIZIO MODIFICA — stato stampa condiviso per entrambi i bottoni ===
  printing = signal(false);
  // === FINE MODIFICA ===

  // Oggi + label leggibile
  today = signal(new Date());
  todayLabel = computed(() =>
    new Intl.DateTimeFormat('it-IT', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(this.today())
  );

  // Filtri
  rangePreset = signal<'today' | '7d' | 'all'>('today');
  status = signal<ReservationStatus | 'all'>('all');
  q = signal<string>('');

  // Range derivato (YYYY-MM-DD)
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

  // Etichetta compatta del range
  rangeLabel = computed(() => {
    const p = this.rangePreset();
    const fmt = (d: Date) =>
      new Intl.DateTimeFormat('it-IT', {
        weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
      }).format(d);
    const today = new Date();
    if (p === 'today') return `Oggi, ${fmt(today)}`;
    if (p === '7d') {
      const from = addDays(new Date(), -7);
      return `${fmt(from)} → ${fmt(today)}`;
    }
    return 'Tutte le date';
  });

  // Dati
  loading = signal(false);
  error = signal<string | null>(null);
  rows = signal<Reservation[]>([]);
  resultsCount = computed(() => this.rows().length);

  // Dipendenze UI
  constructor(
    private modalCtrl: ModalController,
    private toast: ToastController
  ) {}

  // INIT: primo load + ricarica al ritorno su /reservations
  ngOnInit() {
    this.load();
    this.sub = this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(() => this.router.url),
      map(url => url.split('?')[0]),
      distinctUntilChanged()
    ).subscribe(url => {
      if (url === '/reservations') this.load();
    });
  }

  ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  // Helper colori badge
  getStatusColor(s: ReservationStatus) {
    switch (s) {
      case 'pending':   return 'warning';
      case 'accepted':  return 'success';
      case 'rejected':  return 'danger';
      case 'cancelled': return 'medium';
      default:          return 'medium';
    }
  }

  // Carica lista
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
      const data = await firstValueFrom(this.api.list(params));
      this.rows.set(Array.isArray(data) ? data : []);
    } catch (e: any) {
      this.error.set(e?.message ?? 'Errore durante il caricamento');
    } finally {
      this.loading.set(false);
      if (ev) (ev.target as any)?.complete?.();
    }
  }

  // Cambi filtri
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
    this.load();
  }
  clearSearch() {
    if (this.q()) {
      this.q.set('');
      this.load();
    }
  }

  trackById(_i: number, r: Reservation) { return r.id; }

  // === INIZIO MODIFICA — modal azioni stato (accetta/rifiuta/cancella) ===
  async openStatusActions(resv: any) {
    const modal = await this.modalCtrl.create({
      component: StatusActionModalComponent,
      componentProps: { reservationId: resv.id },
      backdropDismiss: false,
    });
    await modal.present();

    const { data, role } = await modal.onDidDismiss();
    if (role !== 'confirm' || !data) {
      (await this.toast.create({ message: 'Chiuso senza modifiche', duration: 900 })).present();
      return;
    }

    const { action, reason } = data as { action: 'accept'|'reject'|'cancel'; reason?: string };
    (await this.toast.create({ message: 'Invio azione...', duration: 800 })).present();

    this.api.updateStatus(resv.id, action, reason).subscribe({
      next: async () => {
        await this.load();
        (await this.toast.create({ message: 'Stato aggiornato ✅', duration: 1500 })).present();
      },
      error: async (err) => {
        (await this.toast.create({
          message: `Errore: ${err?.error?.error || err.message}`,
          duration: 2500,
        })).present();
      }
    });
  }
  // === FINE MODIFICA ===

  // === INIZIO MODIFICA — stampa termica giornaliera ===
  async printTodayThermal() {
    if (this.printing()) return;
    this.printing.set(true);
    try {
      const today = new Date();
      const y = today.getFullYear();
      const m = String(today.getMonth() + 1).padStart(2, '0');
      const d = String(today.getDate()).padStart(2, '0');
      const date = `${y}-${m}-${d}`;

      // Rispetta lo stato attuale (all/pending/...)
      const status = this.status();

      const res = await firstValueFrom(this.api.printDaily({ date, status }));
      await (await this.toast.create({
        message: res?.ok
          ? `Job inviato alla termica${res?.printed_count ? ` (${res.printed_count} righe)` : ''}`
          : 'Invio stampante fallito',
        duration: 1800
      })).present();
    } catch (err: any) {
      await (await this.toast.create({
        message: `Errore stampa: ${err?.error?.error || err?.message || 'unknown'}`,
        duration: 2500
      })).present();
    } finally {
      this.printing.set(false);
    }
  }
  // === FINE MODIFICA ===

  // === INIZIO MODIFICA — stampa segnaposti (uno per prenotazione) ===
  async printPlacecardsToday() {
    if (this.printing()) return;
    this.printing.set(true);
    try {
      const t = new Date();
      const date = `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;

      (await this.toast.create({ message: 'Invio stampa segnaposti…', duration: 800 })).present();

      await firstValueFrom(this.api.printPlacecards(date, 'accepted')); // solo confermate
      (await this.toast.create({ message: 'Segnaposti inviati alla stampante ✅', duration: 1500 })).present();
    } catch (err: any) {
      (await this.toast.create({
        message: `Errore stampa: ${err?.error?.error || err.message}`,
        duration: 2500
      })).present();
    } finally {
      this.printing.set(false);
    }
  }
  // === FINE MODIFICA ===
}
