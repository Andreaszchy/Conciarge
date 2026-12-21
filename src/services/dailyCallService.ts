import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatRoomNumber } from '../types/hotelOps';

const COLLECTION_PATH = 'dailyCallItems';
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type DailyCallStatus = 'pendiente' | 'respondio' | 'no_respondio';

const VALID_STATUSES: ReadonlySet<DailyCallStatus> = new Set([
  'pendiente',
  'respondio',
  'no_respondio',
]);

export const DAILY_CALL_LIMITS = {
  maxIdLength: 128,
  maxRoomNumberLength: 16,
  maxNoteLength: 300,
  maxQueryResults: 200,
} as const;

export interface DailyCallItem {
  id: string;
  roomId: string;
  roomNumber: string;
  fecha: string;
  estado: DailyCallStatus;
  nota: string;
  createdAtIso: string;
}

export interface DailyCallUpdateInput {
  roomId?: string;
  roomNumber?: string;
  fecha?: string;
  estado?: DailyCallStatus;
  nota?: string;
}

interface FirestoreDailyCallDoc {
  ownerId: string;
  roomId: string;
  roomNumber: string;
  fecha: string;
  estado: DailyCallStatus | 'realizada';
  nota: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14) + Date.now().toString(36);
  return `${prefix}_${rand}`;
}

function assertValidId(
  value: string,
  label: string,
  maxLen: number = DAILY_CALL_LIMITS.maxIdLength
): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen || !SAFE_ID_PATTERN.test(trimmed)) {
    throw new Error(`${label} no válido.`);
  }
  return trimmed;
}

function assertValidDate(fecha: string): string {
  const trimmed = fecha.trim();
  if (!DATE_PATTERN.test(trimmed)) {
    throw new Error('Fecha no válida.');
  }
  return trimmed;
}

function normalizeNote(nota: string): string {
  const trimmed = nota.trim();
  if (trimmed.length > DAILY_CALL_LIMITS.maxNoteLength) {
    throw new Error(
      `La nota no puede superar los ${DAILY_CALL_LIMITS.maxNoteLength} caracteres.`
    );
  }
  return trimmed;
}

function normalizeStatus(raw: FirestoreDailyCallDoc['estado']): DailyCallStatus {
  if (raw === 'realizada' || raw === 'respondio') return 'respondio';
  if (raw === 'no_respondio') return 'no_respondio';
  return 'pendiente';
}

function timestampToIso(ts?: Timestamp | null): string {
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  return new Date().toISOString();
}

export function subscribeToCallsByDate(
  ownerId: string,
  dateIso: string,
  onData: (items: DailyCallItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeOwnerId = assertValidId(ownerId, 'Usuario');
  const safeDate = assertValidDate(dateIso);

  const q = query(
    collection(db, COLLECTION_PATH),
    where('ownerId', '==', safeOwnerId),
    where('fecha', '==', safeDate),
    limit(DAILY_CALL_LIMITS.maxQueryResults)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: DailyCallItem[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as FirestoreDailyCallDoc;
        return {
          id: docSnap.id,
          roomId: data.roomId,
          roomNumber: formatRoomNumber(data.roomNumber),
          fecha: data.fecha,
          estado: normalizeStatus(data.estado),
          nota: typeof data.nota === 'string' ? data.nota : '',
          createdAtIso: timestampToIso(data.createdAt),
        };
      });
      list.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_PATH);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function addDailyCallDoc(
  ownerId: string,
  roomId: string,
  roomNumber: string,
  fecha: string
): Promise<string> {
  const safeOwnerId = assertValidId(ownerId, 'Usuario');
  const safeRoomId = assertValidId(roomId, 'Habitación');
  const safeRoomNumber = assertValidId(
    formatRoomNumber(roomNumber),
    'Número de habitación',
    DAILY_CALL_LIMITS.maxRoomNumberLength
  );
  const safeDate = assertValidDate(fecha);
  const callId = makeSafeId('call');
  const path = `${COLLECTION_PATH}/${callId}`;

  try {
    await setDoc(doc(db, COLLECTION_PATH, callId), {
      ownerId: safeOwnerId,
      roomId: safeRoomId,
      roomNumber: safeRoomNumber,
      fecha: safeDate,
      estado: 'pendiente' as DailyCallStatus,
      nota: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return callId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDailyCallDoc(
  callId: string,
  patch: DailyCallUpdateInput
): Promise<void> {
  const safeCallId = assertValidId(callId, 'Registro de llamada');
  const path = `${COLLECTION_PATH}/${safeCallId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.roomId !== undefined) {
    payload.roomId = assertValidId(patch.roomId, 'Habitación');
  }
  if (patch.roomNumber !== undefined) {
    payload.roomNumber = assertValidId(
      formatRoomNumber(patch.roomNumber),
      'Número de habitación',
      DAILY_CALL_LIMITS.maxRoomNumberLength
    );
  }
  if (patch.fecha !== undefined) {
    payload.fecha = assertValidDate(patch.fecha);
  }
  if (patch.estado !== undefined) {
    if (!VALID_STATUSES.has(patch.estado)) {
      throw new Error('Estado de llamada no válido.');
    }
    payload.estado = patch.estado;
  }
  if (patch.nota !== undefined) {
    payload.nota = normalizeNote(patch.nota);
  }

  try {
    await updateDoc(doc(db, COLLECTION_PATH, safeCallId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDailyCallDoc(callId: string): Promise<void> {
  const safeCallId = assertValidId(callId, 'Registro de llamada');
  const path = `${COLLECTION_PATH}/${safeCallId}`;

  try {
    await deleteDoc(doc(db, COLLECTION_PATH, safeCallId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearDailyCallsDocs(callIds: string[]): Promise<void> {
  if (callIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of callIds) {
      const safeCallId = assertValidId(id, 'Registro de llamada');
      batch.delete(doc(db, COLLECTION_PATH, safeCallId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, COLLECTION_PATH);
  }
}
