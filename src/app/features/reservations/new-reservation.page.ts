// src/app/features/reservations/new-reservation.page.ts
// Pagina: Nuova prenotazione (Admin)
//
// Stile: commenti lunghi, log chiari e puntuali.
// LOGICA:
// - Carico le SALE all’avvio (GET /api/rooms).
// - Quando l’utente seleziona una SALA → carico i TAVOLI di quella sala (GET /api/tables/by-room/:id).
// - start_at è una ISO string fornita da ion-datetime inline (niente modal).
// - end_at non la chiediamo: la calcola il BE secondo regole da env (pranzo/cena).
// - In caso di successo → redirect alla LISTA prenotazioni (/reservations).
//
// NOTE IMPORTANTI:
// - Usa il service ReservationsApi dal path CORRETTO: '../../core/api/reservations/reservations.service'.
// - Ho aggiunto log prima e dopo le chiamate API per vedere chiaramente cosa succede.
// - La select Tavoli è disabilitata finché non selezioni la Sala o finché la lista tavoli è vuota.

import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';

// Angular common
import { NgIf, NgFor } from '@angular/common';

// Ionic standalone
import {
  IonContent, IonHeader, IonToolbar, IonTitle,
  IonItem, IonLabel, IonInput, IonButton, IonSelect, IonSelectOption,
  IonTextarea, IonDatetime, IonNote, IonList
} from '@ionic/angular/standalone';

// ⚠️ IMPORT del service (path allineato alla struttura core/api/…)
import { ReservationsApi, Room, Table } from '../../core/reservations/reservations.service';

@Component({
  standalone: true,
  selector: 'app-new-reservation',
  templateUrl: './new-reservation.page.html',
  imports: [
    // Angular
    ReactiveFormsModule, NgIf, NgFor,
    // Ionic
    IonContent, IonHeader, IonToolbar, IonTitle,
    IonItem, IonLabel, IonInput, IonButton, IonSelect, IonSelectOption,
    IonTextarea, IonDatetime, IonNote, IonList
  ]
})
export class NewReservationPage {
  private fb = inject(FormBuilder);
  private api = inject(ReservationsApi);
  private router = inject(Router);

  // Stato UI (signals semplici)
  loading = signal(false);
  rooms   = signal<Room[]>([]);
  tables  = signal<Table[]>([]);

  // Form reattivo: campi base. start_at è ISO generata da <ion-datetime>.
  form = this.fb.group({
    customer_first: [''],
    customer_last : [''],
    phone         : [''],
    email         : ['', Validators.email],
    party_size    : [1,  [Validators.required, Validators.min(1)]],
    start_at      : ['', [Validators.required]],  // ISO (es. 2025-10-12T12:30)
    end_at        : [''],                         // opzionale (BE la calcola)
    room_id       : [null as number | null],
    table_id      : [null as number | null],
    notes         : ['']
  });

  // Helper getter per validazioni UI
  get startCtrl() { return this.form.controls.start_at; }
  get emailCtrl() { return this.form.controls.email; }
  get partyCtrl() { return this.form.controls.party_size; }

  constructor() {
    // 1) Carica le SALE appena entro in pagina
    this.loadRooms();

    // 2) Reazione al cambio SALA → carica TAVOLI della sala selezionata
    this.form.get('room_id')!.valueChanges.subscribe(async (roomId) => {
      // reset del tavolo selezionato
      this.form.patchValue({ table_id: null }, { emitEvent: false });

      if (!roomId) {
        console.log('[NewReservation] room_id nullo → svuoto tables');
        this.tables.set([]);
        return;
      }

      try {
        console.log('[NewReservation] ▶️ chiamata listTablesByRoom(', roomId, ')');
        const rows = await this.api.listTablesByRoom(Number(roomId)).toPromise();
        console.log('[NewReservation] ◀️ risposta listTablesByRoom →', rows);
        this.tables.set(rows || []);
        console.log('[NewReservation] tavoli caricati:', this.tables().length);
      } catch (e) {
        console.warn('[NewReservation] listTablesByRoom KO', e);
        this.tables.set([]);
      }
    });

    // 3) Debug: vedere i cambi di data/ora
    this.form.get('start_at')!.valueChanges.subscribe(v =>
      console.log('⏰ [NewReservation] start_at →', v)
    );
  }

  async loadRooms() {
    try {
      console.log('[NewReservation] ▶️ chiamata listRooms()');
      const rows = await this.api.listRooms().toPromise();
      console.log('[NewReservation] ◀️ risposta rooms →', rows);
      this.rooms.set(rows || []);
      console.log('[NewReservation] sale caricate:', this.rooms().length);

      // UX: se ho almeno una sala, posso pre-selezionarla per velocizzare
      if (this.rooms().length && !this.form.value.room_id) {
        const firstId = this.rooms()[0].id;
        console.log('[NewReservation] pre-seleziono room_id =', firstId);
        this.form.patchValue({ room_id: firstId });
        // NB: la patch scatena la valueChanges e quindi carica i tavoli
      }
    } catch (e) {
      console.warn('[NewReservation] listRooms KO', e);
      this.rooms.set([]);
    }
  }

  async onSubmit() {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    try {
      // Costruisco DTO "pulito"
      const v = this.form.value;
      const dto = {
        customer_first: v.customer_first?.trim() || null,
        customer_last : v.customer_last?.trim() || null,
        phone         : v.phone?.trim() || null,
        email         : v.email?.trim() || null,
        party_size    : v.party_size!,
        start_at      : v.start_at!,          // ISO locale; il BE normalizza e calcola end_at
        end_at        : v.end_at || null,     // opzionale (non necessaria)
        notes         : v.notes?.trim() || null,
        table_id      : v.table_id || null
      };

      console.log('📨 [NewReservation] create →', dto);
      const res = await this.api.create(dto);
      console.log('✅ [NewReservation] created →', res);

      // Dopo salvataggio → vai alla lista
      this.router.navigateByUrl('/reservations');

    } catch (e: any) {
      console.error('💥 [NewReservation] create KO', e);
      alert(e?.error?.message || e?.message || 'Errore creazione prenotazione');
    } finally {
      this.loading.set(false);
    }
  }
}
