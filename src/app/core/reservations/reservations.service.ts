// src/app/core/reservations/reservations.service.ts
//
// Service unico per:
//  - Prenotazioni (list/byId/create)
//  - Supporto UI: Rooms e Tables (lista, per sala, cambio stato)
//
// Stile: commenti lunghi, tipi chiari, niente sorprese.
// NOTE IMPORTANTI:
//  1) Il BE **NON** usa più la colonna inesistente `t.label`. Al suo posto
//     genera un alias `label` come "Tavolo <numero>" (o fallback all'id).
//     Qui nel FE tipizziamo `label?: string` ma NON lo pretendiamo: se manca
//     usiamo `table_number`/`id`.
//  2) Le query di lista accettano filtri tipizzati (ReservationQuery).
//  3) Per `create()` uso firstValueFrom per avere una Promise comoda nel FE.
//
// Rotte BE attese:
//   GET  /api/rooms
//   GET  /api/tables
//   GET  /api/tables/by-room/:roomId
//   PATCH /api/tables/:id/status   { status: 'free'|'reserved'|'occupied' }
//   GET  /api/reservations?from=YYYY-MM-DD&to=YYYY-MM-DD&status=all|pending|...
//   GET  /api/reservations/:id
//   POST /api/reservations         { ...NewReservationDto }
//
// Se cambi qualcosa nel BE, aggiorna qui le path in un solo punto!

import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../tokens';

// ---------------------- Tipi Rooms/Tables ----------------------

export interface Room {
  id: number;
  name: string;
  is_active?: 0 | 1 | boolean;
  sort_order?: number | null;
}

export type TableStatus = 'free' | 'reserved' | 'occupied';

export interface Table {
  id: number;
  room_id: number | null;
  table_number?: number | null;
  capacity?: number | null;     // nel BE seats -> capacity
  status?: TableStatus;
  label?: string;               // alias "Tavolo <n>" generato dal BE (opzionale)
  updated_at?: string;          // ISO
}

// ---------------------- Tipi Reservations ----------------------

export type ReservationStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export interface Reservation {
  id: number;
  customer_first?: string | null;
  customer_last?: string | null;
  phone?: string | null;
  email?: string | null;
  party_size: number;
  start_at: string;               // ISO (UTC lato BE)
  end_at: string;                 // ISO (calcolata dal BE)
  status: ReservationStatus;
  table_id?: number | null;
  table_number?: number | null;
  room_id?: number | null;
  table_name?: string | null;     // es. "Tavolo 12" (opzionale)
  notes?: string | null;
  created_at?: string;            // ISO
}

// Filtri lista prenotazioni (coerenti col BE)
export interface ReservationQuery {
  from?: string;                             // YYYY-MM-DD  (UTC day)
  to?: string;                               // YYYY-MM-DD
  status?: ReservationStatus | 'all';        // default: all
  q?: string;                                // ricerca full-text (nome/tel/email)
}

// DTO creazione prenotazione
export interface NewReservationDto {
  customer_first?: string | null;
  customer_last?: string | null;
  phone?: string | null;
  email?: string | null;
  party_size: number;
  start_at: string;               // ISO locale dal FE; BE normalizza/usa regole env
  end_at?: string | null;         // opzionale: se non presente la calcola il BE
  notes?: string | null;
  table_id?: number | null;
  client_token?: string | null;
}

// === INIZIO MODIFICA (CountByStatus types) ===
// ✅ Aggiunto: risposta per conteggi per status (usata nel badge)
export interface CountByStatusResponse {
  pending?: number;
  accepted?: number;
  rejected?: number;
  cancelled?: number;
  total?: number;
}
// === FINE MODIFICA ===

  // === INIZIO MODIFICA STEP 4 — metodo updateStatus ===
export type ReservationAction = 'accept' | 'reject' | 'cancel';

@Injectable({ providedIn: 'root' })
export class ReservationsApi {
  private http = inject(HttpClient);
  private base = inject(API_URL); // es. '/api'




// PRINTER API ACLL  
// ...import HttpClient ecc.
printDaily(payload: { date?: string; status?: string } = {}) {
  // usa lo stesso baseUrl delle altre chiamate, ad es. '/api'
  return this.http.post<{ ok: boolean; job_id?: string; printed_count?: number }>(
    `${this.base}/reservations/print/daily`,
    payload
  );
}

printPlacecards(date: string, status: string = 'accepted', qrBaseUrl?: string) {
  return this.http.post(`${this.base}/reservations/print/placecards`, {
    date, status, qr_base_url: qrBaseUrl
  });
}



updateStatus(id: number, action: ReservationAction, reason?: string) {
  const url = `${this.base}/reservations/${id}/status`; // 👉 /api/reservations/:id/status
  return this.http.put<{ ok: boolean; reservation: any }>(url, { action, reason });
}
// === FINE MODIFICA STEP 4 ===

  // ---------------------- Reservations ----------------------

  /** Lista prenotazioni con filtri opzionali */
  list(params: ReservationQuery = {}) {
    const httpParams = new HttpParams({ fromObject: toStringParams(params) });
    return this.http.get<Reservation[]>(`${this.base}/reservations`, { params: httpParams });
  }

  /** Dettaglio prenotazione */
  byId(id: number) {
    return this.http.get<Reservation>(`${this.base}/reservations/${id}`);
  }

  /** Crea prenotazione (ritorna la prenotazione completa dal BE) */
  async create(dto: NewReservationDto): Promise<Reservation> {
    return await firstValueFrom(
      this.http.post<Reservation>(`${this.base}/reservations`, dto)
    );
  }

  // ---------------------- Rooms/Tables (supporto UI) ----------------------

  /** Lista sale */
  listRooms() {
    return this.http.get<Room[]>(`${this.base}/rooms`);
  }

  /** Lista TUTTI i tavoli */
  listTables() {
    return this.http.get<Table[]>(`${this.base}/tables`);
  }

  /** Lista tavoli per sala */
  listTablesByRoom(roomId: number) {
    return this.http.get<Table[]>(`${this.base}/tables/by-room/${roomId}`);
  }

  /** Aggiorna lo stato di un tavolo (free|reserved|occupied) */
  updateTableStatus(id: number, status: TableStatus) {
    return this.http.patch<{ ok: boolean; id: number; status: TableStatus }>(
      `${this.base}/tables/${id}/status`,
      { status }
    );
  }

    // === INIZIO MODIFICA (countByStatus) ===
  // ✅ Aggiunto: chiama il BE per avere il conteggio per status.
  //    - params.from / params.to: 'YYYY-MM-DD'
  //    - Ritorna { pending, accepted, rejected, cancelled, total }
  countByStatus(params: { from?: string; to?: string }) {
    const httpParams = new HttpParams({ fromObject: cleanParams(params) });
    return this.http.get<CountByStatusResponse>(`${this.base}/reservations/support/count-by-status`, {
      params: httpParams
    });
  }
  // === FINE MODIFICA ===

}



// Helper piccolo: toglie undefined/null
function cleanParams<T extends Record<string, any>>(p: T): Record<string, string> {
  const out: Record<string, string> = {};
  Object.keys(p || {}).forEach(k => {
    const v = (p as any)[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') out[k] = String(v);
  });
  return out;
}

// Converte i filtri in stringhe per HttpParams (ignora vuoti/"all")
function toStringParams(q: ReservationQuery): Record<string, string> {
  const out: Record<string, string> = {};
  if (q.from) out['from'] = String(q.from);
  if (q.to) out['to'] = String(q.to);
  if (q.status && q.status !== 'all') out['status'] = String(q.status);
  if (q.q) out['q'] = String(q.q);
  return out;
}




