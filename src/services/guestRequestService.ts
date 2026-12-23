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
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  GUEST_REQUEST_TYPES,
  type GuestRequest,
  type GuestRequestInput,
  type GuestRequestStatus,
  type GuestRequestType,
  type GuestRequestUpdateInput,
} from '../types/hotelOps';

const COLLECTION_PATH = 'guestRequests';
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const VALID_TYPES: ReadonlySet<GuestRequestType> = new Set(GUEST_REQUEST_TYPES);
const VALID_STATUSES: ReadonlySet<GuestRequestStatus> = new Set(['pendiente', 'atendida']);

export const GUEST_REQUEST_LIMITS = {
  maxIdLength: 128,
  maxDescriptionLength: 1000,
  maxQueryResults: 200,
} as const;

interface FirestoreGuestRequestDoc {
  ownerId: string;
  roomId: string;
  tipo: GuestRequestType;
  descripcion: string;
  estado: GuestRequestStatus;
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

function assertValidId(value: string, label: string): string {
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.length > GUEST_REQUEST_LIMITS.maxIdLength ||
    !SAFE_ID_PATTERN.test(trimmed)
  ) {
    throw new Error(`${label} no válido.`);
  }
  return trimmed;
}

function normalizeDescription(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('Describe la solicitud del huésped.');
  }
  if (trimmed.length > GUEST_REQUEST_LIMITS.maxDescriptionLength) {
    throw new Error(
      `La descripción no puede superar los ${GUEST_REQUEST_LIMITS.maxDescriptionLength} caracteres.`
    );
  }
  return trimmed;
}

function timestampToIso(ts?: Timestamp | null): string {
  if (ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  return new Date().toISOString();
}

export function subscribeToGuestRequests(
  onData: (requests: GuestRequest[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, COLLECTION_PATH),
    where('estado', 'in', ['pendiente', 'atendida']),
    limit(GUEST_REQUEST_LIMITS.maxQueryResults)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: GuestRequest[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as FirestoreGuestRequestDoc;
        return {
          id: docSnap.id,
          ownerId: data.ownerId,
          roomId: data.roomId,
          tipo: data.tipo,
          descripcion: data.descripcion,
          estado: data.estado,
          fecha: timestampToIso(data.createdAt),
        };
      });
      list.sort((a, b) => b.fecha.localeCompare(a.fecha));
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

export async function createGuestRequestDoc(
  ownerId: string,
  input: GuestRequestInput
): Promise<string> {
  const safeOwnerId = assertValidId(ownerId, 'Usuario');
  const safeRoomId = assertValidId(input.roomId, 'Habitación');
  if (!VALID_TYPES.has(input.tipo)) {
    throw new Error('Tipo de solicitud no válido.');
  }
  const descripcion = normalizeDescription(input.descripcion);
  const requestId = makeSafeId('sol');
  const path = `${COLLECTION_PATH}/${requestId}`;

  try {
    await setDoc(doc(db, COLLECTION_PATH, requestId), {
      ownerId: safeOwnerId,
      roomId: safeRoomId,
      tipo: input.tipo,
      descripcion,
      estado: 'pendiente' as GuestRequestStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGuestRequestDoc(
  requestId: string,
  patch: GuestRequestUpdateInput
): Promise<void> {
  const safeRequestId = assertValidId(requestId, 'Solicitud');
  const path = `${COLLECTION_PATH}/${safeRequestId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.roomId !== undefined) {
    payload.roomId = assertValidId(patch.roomId, 'Habitación');
  }
  if (patch.tipo !== undefined) {
    if (!VALID_TYPES.has(patch.tipo)) {
      throw new Error('Tipo de solicitud no válido.');
    }
    payload.tipo = patch.tipo;
  }
  if (patch.descripcion !== undefined) {
    payload.descripcion = normalizeDescription(patch.descripcion);
  }
  if (patch.estado !== undefined) {
    if (!VALID_STATUSES.has(patch.estado)) {
      throw new Error('Estado de solicitud no válido.');
    }
    payload.estado = patch.estado;
  }

  try {
    await updateDoc(doc(db, COLLECTION_PATH, safeRequestId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGuestRequestDoc(requestId: string): Promise<void> {
  const safeRequestId = assertValidId(requestId, 'Solicitud');
  const path = `${COLLECTION_PATH}/${safeRequestId}`;

  try {
    await deleteDoc(doc(db, COLLECTION_PATH, safeRequestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
