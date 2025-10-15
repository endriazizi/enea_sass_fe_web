// src/app/features/reservations/reservations-list.page.ts
// Lista Prenotazioni (Admin) — filtri rapidi + ricerca + refresher.
// ATTENZIONE: questo file NON deve contenere HTML. Il template è esterno.

import { Component, computed, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { NgFor, NgIf, DatePipe, AsyncPipe } from '@angular/common';

import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonList,
  IonItem,
  IonLabel,
  IonBadge,
  IonButtons,
  IonButton,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
} from '@ionic/angular/standalone';
import { Router, RouterLink,NavigationEnd } from '@angular/router';


// === INIZIO MODIFICA STEP 4 — imports ===
import { ModalController, ToastController } from '@ionic/angular';
import { StatusActionModalComponent } from './_components/status-action.modal';
// === FINE MODIFICA STEP 4 ===

import {
  ReservationsApi,
  Reservation,
  ReservationStatus,
} from '../../core/reservations/reservations.service';

import { addDays, fmtDate, todayISO } from '../../shared/utils.date';


import { filter, map, distinctUntilChanged, Subscription } from 'rxjs';


@Component({
  standalone: true,
  selector: 'app-reservations-list',
  templateUrl: './reservations-list.page.html', // 👈 Template esterno
  imports: [
    // Angular
    NgFor,
    NgIf,
    DatePipe,
    AsyncPipe,
    RouterLink,
    // Ionic
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonButtons,
    IonButton,
    IonIcon,
    IonRefresher,
    IonRefresherContent,
    IonSearchbar,
    IonSegment,
    IonSegmentButton,
  ],
   providers: [ModalController, ToastController], // ✅
})
export class ReservationsListPage implements OnInit, OnDestroy {
  private api = inject(ReservationsApi);
    private router = inject(Router);        // ADD
  private navSub?: Subscription;          // ADD
  private firstAutoLoadDone = false;      // ADD
   private sub?: Subscription;

// PRINTER STRAT

   printing = signal(false);

async printTodayThermal() {
  if (this.printing()) return;
  this.printing.set(true);
  try {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    const date = `${y}-${m}-${d}`;

    // se vuoi rispettare il filtro di stato corrente:
    const status = this.status(); // 'all' | 'pending' | ...

    const res = await this.api.printDaily({ date, status }).toPromise();
    console.log('[PRINT] daily →', res);
    (await this.toast.create({
      message: res?.ok
        ? `Job inviato alla termica${res?.printed_count ? ` (${res.printed_count} righe)` : ''}`
        : 'Invio stampante fallito',
      duration: 1800
    })).present();
  } catch (err: any) {
    console.error('[PRINT] error', err);
    (await this.toast.create({
      message: `Errore stampa: ${err?.error?.error || err?.message || 'unknown'}`,
      duration: 2500
    })).present();
  } finally {
    this.printing.set(false);
  }
}



async printPlacecardsToday() {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;

  (await this.toast.create({ message: 'Invio stampa segnaposti…', duration: 1000 })).present();

  this.api.printPlacecards(date, 'accepted').subscribe({
    next: async (_res: any) => {
      (await this.toast.create({ message: 'Segnaposti inviati alla stampante ✅', duration: 1500 })).present();
    },
    error: async (err) => {
      console.error('printPlacecardsToday ERR', err);
      (await this.toast.create({
        message: `Errore stampa: ${err?.error?.error || err.message}`,
        duration: 2500
      })).present();
    }
  });
}
// PRINTER END




  // === INIZIO MODIFICA STEP 4 — ctor deps ===
  constructor(
    /* ...esistenti... */
    private modalCtrl: ModalController,
    private toast: ToastController
  ) {}


  
  // === FINE MODIFICA STEP 4 ===

  today = signal(new Date());
  todayLabel = computed(() =>
    new Intl.DateTimeFormat('it-IT', {
      weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(this.today())
  );


 // 👇 etichetta compatta del range corrente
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

  resultsCount = computed(() => this.rows().length);
  

// ADD: carica all'inizio e quando torni su /reservations
ngOnInit() {
    // primo caricamento
    this.load();

    // ricarica quando torni su /reservations
    this.sub = this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(() => this.router.url),
      map(url => url.split('?')[0]),               // ignora query
      distinctUntilChanged()
    ).subscribe(url => {
      if (url === '/reservations') this.load();
    });
  }



ngOnDestroy() {
  this.navSub?.unsubscribe();
}

// ADD: evita doppi load ravvicinati (es. ngOnInit + ionViewWillEnter)
private safeAutoLoad() {
  if (this.loading()) return;         // se già sta caricando, salta
  this.load();
}




async testToast() {
  (await this.toast.create({ message: 'Toast OK 👍', duration: 1200 })).present();
}



  // === INIZIO MODIFICA STEP 4 — open modal ===
async openStatusActions(resv: any) {
  const modal = await this.modalCtrl.create({
    component: StatusActionModalComponent,
    componentProps: { reservationId: resv.id },
    backdropDismiss: false, // 👈 niente chiusura accidentale
  });
  await modal.present();

  // Usa onDidDismiss (più affidabile per recuperare i dati)
  const { data, role } = await modal.onDidDismiss();
  console.log('[openStatusActions] role,data →', role, data);

  if (role !== 'confirm' || !data) {
    (await this.toast.create({ message: 'Chiuso senza modifiche', duration: 900 })).present();
    return;
  }

  const { action, reason } = data as { action: 'accept'|'reject'|'cancel'; reason?: string };
  console.log('[openStatusActions] PUT /status →', resv.id, action, reason);

  // Toast di “pre-invio” per capire se arriviamo qui
  (await this.toast.create({ message: 'Invio azione...', duration: 800 })).present();

  this.api.updateStatus(resv.id, action, reason).subscribe({
    next: async (res) => {
      console.log('[openStatusActions] PUT OK →', res);
      await this.load();
      (await this.toast.create({ message: 'Stato aggiornato ✅', duration: 1500 })).present();
    },
    error: async (err) => {
      console.error('[openStatusActions] PUT ERR →', err);
      (await this.toast.create({

        message: `Errore: ${err?.error?.error || err.message}`,
        duration: 2500,
      })).present();
    }
  });
}

// === FINE MODIFICA STEP 4 ===



  // Stato filtri (signals)
  // rangePreset = signal<'today' | '7d' | 'all'>('today');
    // CHANGE: preset default → 'all'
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
      case 'pending':
        return 'warning';
      case 'accepted':
        return 'success';
      case 'rejected':
        return 'danger';
      case 'cancelled':
        return 'medium';
      default:
        return 'medium';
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

  trackById(_i: number, r: Reservation) {
    return r.id;
  }
}
