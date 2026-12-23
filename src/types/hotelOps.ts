export type RoomStatus =
  | 'sucia'
  | 'en_limpieza'
  | 'limpia'
  | 'inspeccionada'
  | 'fuera_de_servicio';

export type FloorLevel = 'bajo' | 'medio' | 'alto';

export interface Hotel {
  id: string;
  nombre: string;
  totalRooms: number;
}

export interface Room {
  id: string;
  hotelId: string;
  edificio: string;
  vista: string;
  piso: number;
  numero: string;
  estado: RoomStatus;
}

export interface RoomInput {
  hotelId: string;
  edificio: string;
  vista: string;
  piso: number;
  numero: string;
  estado: RoomStatus;
}

export interface Camarista {
  id: string;
  nombre: string;
}

export interface RoomAssignment {
  roomId: string;
  camaristaId: string;
}

export interface RoomStatusHistoryEntry {
  id: string;
  roomId: string;
  previousStatus: RoomStatus;
  newStatus: RoomStatus;
  timestamp: string;
}

// --- Mantenimiento ---
export type TicketPriority = 'baja' | 'media' | 'alta' | 'urgente';
export type TicketStatus = 'abierto' | 'en_progreso' | 'resuelto';
export type TicketOrigin = 'manual' | 'encuesta';

export interface MaintenanceTicket {
  id: string;
  roomId: string;
  titulo: string;
  descripcion: string;
  prioridad: TicketPriority;
  estado: TicketStatus;
  responsable: string;
  origen: TicketOrigin;
  fechaCreacion: string;
  fechaCierre: string | null;
}

export interface MaintenanceTicketInput {
  roomId: string;
  titulo: string;
  descripcion: string;
  prioridad: TicketPriority;
  responsable: string;
  origen?: TicketOrigin;
}

// --- Recepción (Huéspedes y Estancias, sin tarifas ni pagos) ---
export type StayStatus = 'reservada' | 'en_casa' | 'finalizada';

export interface Huesped {
  id: string;
  nombre: string;
}

export interface Estancia {
  id: string;
  huespedId: string;
  roomId: string;
  fechaEntrada: string; // YYYY-MM-DD
  fechaSalida: string; // YYYY-MM-DD
  estado: StayStatus;
  plan: GuestPlanType;
  acompanantes: string[];
}

export interface CreateStayInput {
  huespedId?: string;
  nuevoHuespedNombre?: string;
  roomId: string;
  fechaEntrada: string;
  fechaSalida: string;
  estado?: StayStatus;
  plan?: GuestPlanType;
  acompanantes?: string[];
}

// --- Encuestas por habitación (QR /encuesta/:roomId) ---
export type SurveyAreaKey =
  | 'limpieza'
  | 'recepcion'
  | 'alberca'
  | 'restaurantes'
  | 'mantenimiento';

export type RoomSurveyRatings = Record<SurveyAreaKey, number>;

export interface RoomSurveyResponse {
  id: string;
  estanciaId: string | null;
  roomId: string;
  hotel: string;
  edificio: string;
  piso: number;
  vista: string;
  numero: string;
  calificaciones: RoomSurveyRatings;
  nps: number; // 0 to 10
  comentario: string;
  fecha: string; // ISO
  promedio: number;
  alertaGenerada?: {
    tipo: 'ticket' | 'solicitud';
    referenciaId: string;
  } | null;
}

export interface RoomSurveySubmissionInput {
  roomId: string;
  estanciaId?: string | null;
  calificaciones: RoomSurveyRatings;
  nps: number;
  comentario: string;
}

// --- Solicitudes de huéspedes ---
export type GuestRequestType =
  | 'toallas'
  | 'ama_de_llaves'
  | 'mantenimiento'
  | 'cambio_habitacion'
  | 'extension_estancia'
  | 'late_checkout'
  | 'amenidades'
  | 'restaurantes'
  | 'transporte_equipaje'
  | 'objeto_olvidado'
  | 'queja'
  | 'otro';
export type GuestRequestStatus = 'pendiente' | 'atendida';

export interface GuestRequest {
  id: string;
  ownerId?: string;
  roomId: string;
  tipo: GuestRequestType;
  descripcion: string;
  estado: GuestRequestStatus;
  fecha: string; // ISO
}

export interface GuestRequestInput {
  roomId: string;
  tipo: GuestRequestType;
  descripcion: string;
}

export interface GuestRequestUpdateInput {
  roomId?: string;
  tipo?: GuestRequestType;
  descripcion?: string;
  estado?: GuestRequestStatus;
}

// --- Alertas operativas en tiempo real (ej. encuesta con promedio <= 2) ---
export interface OpsAlert {
  id: string;
  roomId: string;
  roomNumero: string;
  hotelNombre: string;
  promedio: number;
  tipoAccion: 'ticket' | 'solicitud';
  referenciaId: string;
  mensaje: string;
  fecha: string;
  leida: boolean;
}

// --- Reservaciones de Restaurantes ---
export type GuestPlanType = 'all_inclusive' | 'ep' | 'elite' | 'elite_millonarios';
export type RestaurantReservationStatus = 'confirmada' | 'sentada' | 'completada' | 'cancelada';

export interface RestaurantConfig {
  id: string;
  nombre: string;
  cocina: string;
  ubicacion: string;
  codigoVestimenta: string;
  capacidadPorTurno: number;
  cupoEstandar: number;
  cupoElite: number;
  horaInicio: string; // HH:mm e.g. '17:30'
  horaFin: string; // HH:mm e.g. '21:30'
  intervaloMinutos: number; // default 30
  activo: boolean;
  diasOperacion: number[]; // 0 (Dom) - 6 (Sáb)
}

export interface RestaurantSlotExtra {
  estandarExtra: number;
  eliteExtra: number;
}

export interface RestaurantDailyOverride {
  id: string; // `${restaurantId}|${fecha}`
  restaurantId: string;
  fecha: string; // YYYY-MM-DD
  abierto: boolean;
  turnosCerrados: string[]; // HH:mm
  turnosExtra: Record<string, RestaurantSlotExtra>;
  horariosAdicionales: string[]; // HH:mm
}

export interface RestaurantReservationRules {
  maxDiasAnticipacionEstandar: number; // default 1 (hoy y mañana)
  maxDiasAnticipacionElite: number; // default 6 (toda la semana: 7 días)
  maxReservacionesPorDiaPorHabitacion: number; // default 1
  maxPersonasPorReservacion: number; // default 5 pax por mesa y habitación
  limiteSemanalElite: number | null; // null = 1 por día toda la semana, o número opcional
  liberarCupoEliteMismoDia: boolean; // default true
}

export interface RestaurantReservation {
  id: string;
  codigo: string;
  restaurantId: string;
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:mm
  huespedNombre: string;
  habitacionNumero: string;
  roomId: string | null;
  plan: GuestPlanType;
  personas: number;
  estado: RestaurantReservationStatus;
  notas: string;
  usoCupoEliteLiberado: boolean;
  fechaCreacion: string;
}

export interface CreateRestaurantReservationInput {
  restaurantId: string;
  fecha: string;
  hora: string;
  huespedNombre: string;
  habitacionNumero: string;
  roomId?: string | null;
  plan: GuestPlanType;
  personas: number;
  notas?: string;
  forzarAdministrador?: boolean;
}

export interface UpdateRestaurantReservationInput {
  personas?: number;
  hora?: string;
  notas?: string;
  forzarAdministrador?: boolean;
}

export interface SlotAvailability {
  hora: string;
  isDayOpen: boolean;
  isSlotOpen: boolean;
  standardCap: number;
  eliteCap: number;
  totalCap: number;
  usedStandard: number;
  usedElite: number;
  totalUsed: number;
  totalRemaining: number;
  ownStandardRemaining: number;
  ownEliteRemaining: number;
  releasedEliteForStandard: number;
  availableForStandard: number;
  availableForElite: number;
}

export interface CsvImportResult {
  importedCount: number;
  skippedDuplicates: string[];
  invalidRows: number;
  totalProcessed: number;
}

export interface HotelOpsSnapshot {
  hotels: Hotel[];
  rooms: Room[];
  camaristas: Camarista[];
  responsablesMantenimiento: string[];
  assignments: RoomAssignment[];
  history: RoomStatusHistoryEntry[];
  tickets: MaintenanceTicket[];
  huespedes: Huesped[];
  estancias: Estancia[];
  roomSurveys: RoomSurveyResponse[];
  solicitudes: GuestRequest[];
  alerts: OpsAlert[];
  restaurants: RestaurantConfig[];
  restaurantOverrides: RestaurantDailyOverride[];
  restaurantReservations: RestaurantReservation[];
  restaurantRules: RestaurantReservationRules;
}

export interface HotelOpsRepository {
  loadInitialSnapshot(): Promise<HotelOpsSnapshot>;
  createRoom(input: RoomInput): Promise<Room>;
  updateRoom(roomId: string, input: RoomInput): Promise<Room>;
  deleteRoom(roomId: string): Promise<void>;
  changeRoomStatus(
    roomId: string,
    newStatus: RoomStatus
  ): Promise<{ room: Room; historyEntry: RoomStatusHistoryEntry | null }>;
  assignCamarista(roomId: string, camaristaId: string | null): Promise<RoomAssignment | null>;
  assignCamaristaByFloor(params: {
    hotelId: string;
    edificio: string;
    piso: number;
    camaristaId: string | null;
  }): Promise<{ updatedRoomIds: string[]; assignments: RoomAssignment[] }>;
  importRoomsFromCsv(csvText: string, defaultHotelId?: string): Promise<{
    result: CsvImportResult;
    rooms: Room[];
  }>;
  exportRoomsToCsv(rooms: Room[], hotels: Hotel[]): string;

  // Mantenimiento
  createTicket(input: MaintenanceTicketInput): Promise<HotelOpsSnapshot>;
  updateTicket(
    ticketId: string,
    patch: Partial<Pick<MaintenanceTicket, 'estado' | 'prioridad' | 'responsable' | 'titulo' | 'descripcion'>>
  ): Promise<HotelOpsSnapshot>;

  // Recepción
  createStay(input: CreateStayInput): Promise<HotelOpsSnapshot>;
  reassignStayRoom(stayId: string, newRoomId: string): Promise<HotelOpsSnapshot>;
  checkInStay(
    stayId: string,
    plan?: GuestPlanType,
    acompanantes?: string[]
  ): Promise<HotelOpsSnapshot>;
  updateStayPlan(
    stayId: string,
    plan: GuestPlanType,
    acompanantes?: string[]
  ): Promise<HotelOpsSnapshot>;
  checkOutStay(stayId: string): Promise<HotelOpsSnapshot>;

  // Encuestas por habitación
  submitRoomSurvey(input: RoomSurveySubmissionInput): Promise<{
    survey: RoomSurveyResponse;
    snapshot: HotelOpsSnapshot;
  }>;
  dismissAlert(alertId: string): Promise<HotelOpsSnapshot>;

  // Solicitudes
  createGuestRequest(input: GuestRequestInput): Promise<HotelOpsSnapshot>;
  updateGuestRequest(requestId: string, patch: GuestRequestUpdateInput): Promise<HotelOpsSnapshot>;
  updateGuestRequestStatus(requestId: string, estado: GuestRequestStatus): Promise<HotelOpsSnapshot>;
  deleteGuestRequest(requestId: string): Promise<HotelOpsSnapshot>;

  // Reservaciones de Restaurantes
  createRestaurantReservation(input: CreateRestaurantReservationInput): Promise<{
    reservation: RestaurantReservation;
    snapshot: HotelOpsSnapshot;
  }>;
  updateRestaurantReservation(
    reservationId: string,
    patch: UpdateRestaurantReservationInput
  ): Promise<{
    reservation: RestaurantReservation;
    snapshot: HotelOpsSnapshot;
  }>;
  updateRestaurantReservationStatus(
    reservationId: string,
    estado: RestaurantReservationStatus
  ): Promise<HotelOpsSnapshot>;
  updateRestaurantConfig(
    restaurantId: string,
    patch: Partial<Omit<RestaurantConfig, 'id'>>
  ): Promise<HotelOpsSnapshot>;
  createRestaurant(input: Omit<RestaurantConfig, 'id'>): Promise<HotelOpsSnapshot>;
  saveRestaurantDailyOverride(override: RestaurantDailyOverride): Promise<HotelOpsSnapshot>;
  updateRestaurantRules(
    patch: Partial<RestaurantReservationRules>
  ): Promise<HotelOpsSnapshot>;
}

export const ROOM_STATUS_ORDER: RoomStatus[] = [
  'sucia',
  'en_limpieza',
  'limpia',
  'inspeccionada',
  'fuera_de_servicio',
];

export interface RoomStatusMeta {
  label: string;
  shortLabel: string;
  swatchClass: string;
  cellClass: string;
  cellSelectedRing: string;
  textClass: string;
  columnHeaderClass: string;
  buttonActiveClass: string;
  nextStatus?: RoomStatus;
  nextActionLabel?: string;
}

export const ROOM_STATUS_META: Record<RoomStatus, RoomStatusMeta> = {
  sucia: {
    label: 'Sucia',
    shortLabel: 'Sucia',
    swatchClass: 'bg-rose-600',
    cellClass: 'bg-rose-50 border-rose-300 text-rose-950 hover:bg-rose-100/80',
    cellSelectedRing: 'ring-2 ring-rose-600 ring-offset-1',
    textClass: 'text-rose-800',
    columnHeaderClass: 'border-t-2 border-t-rose-600',
    buttonActiveClass: 'bg-rose-700 text-white border-rose-700',
    nextStatus: 'en_limpieza',
    nextActionLabel: 'Iniciar limpieza',
  },
  en_limpieza: {
    label: 'En limpieza',
    shortLabel: 'Limpieza',
    swatchClass: 'bg-amber-500',
    cellClass: 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100/80',
    cellSelectedRing: 'ring-2 ring-amber-600 ring-offset-1',
    textClass: 'text-amber-800',
    columnHeaderClass: 'border-t-2 border-t-amber-500',
    buttonActiveClass: 'bg-amber-600 text-white border-amber-600',
    nextStatus: 'limpia',
    nextActionLabel: 'Marcar limpia',
  },
  limpia: {
    label: 'Limpia',
    shortLabel: 'Limpia',
    swatchClass: 'bg-sky-600',
    cellClass: 'bg-sky-50 border-sky-300 text-sky-950 hover:bg-sky-100/80',
    cellSelectedRing: 'ring-2 ring-sky-600 ring-offset-1',
    textClass: 'text-sky-800',
    columnHeaderClass: 'border-t-2 border-t-sky-600',
    buttonActiveClass: 'bg-sky-700 text-white border-sky-700',
    nextStatus: 'inspeccionada',
    nextActionLabel: 'Inspeccionar',
  },
  inspeccionada: {
    label: 'Inspeccionada',
    shortLabel: 'Inspec.',
    swatchClass: 'bg-emerald-600',
    cellClass: 'bg-emerald-50 border-emerald-300 text-emerald-950 hover:bg-emerald-100/80',
    cellSelectedRing: 'ring-2 ring-emerald-600 ring-offset-1',
    textClass: 'text-emerald-800',
    columnHeaderClass: 'border-t-2 border-t-emerald-600',
    buttonActiveClass: 'bg-emerald-700 text-white border-emerald-700',
    nextStatus: 'sucia',
    nextActionLabel: 'Marcar sucia',
  },
  fuera_de_servicio: {
    label: 'Fuera de servicio',
    shortLabel: 'F. servicio',
    swatchClass: 'bg-slate-600',
    cellClass: 'bg-slate-200/80 border-slate-400 text-slate-900 hover:bg-slate-200',
    cellSelectedRing: 'ring-2 ring-slate-700 ring-offset-1',
    textClass: 'text-slate-700',
    columnHeaderClass: 'border-t-2 border-t-slate-600',
    buttonActiveClass: 'bg-slate-800 text-white border-slate-800',
    nextStatus: 'sucia',
    nextActionLabel: 'Rehabilitar (sucia)',
  },
};

export const TICKET_PRIORITY_ORDER: TicketPriority[] = ['urgente', 'alta', 'media', 'baja'];

export const TICKET_PRIORITY_META: Record<
  TicketPriority,
  { label: string; textClass: string; swatchClass: string }
> = {
  urgente: { label: 'Urgente', textClass: 'text-rose-800', swatchClass: 'bg-rose-600' },
  alta: { label: 'Alta', textClass: 'text-amber-800', swatchClass: 'bg-amber-500' },
  media: { label: 'Media', textClass: 'text-sky-800', swatchClass: 'bg-sky-600' },
  baja: { label: 'Baja', textClass: 'text-slate-600', swatchClass: 'bg-slate-400' },
};

export const TICKET_STATUS_ORDER: TicketStatus[] = ['abierto', 'en_progreso', 'resuelto'];

export const TICKET_STATUS_META: Record<
  TicketStatus,
  { label: string; textClass: string; swatchClass: string; columnHeaderClass: string }
> = {
  abierto: {
    label: 'Abierto',
    textClass: 'text-rose-800',
    swatchClass: 'bg-rose-600',
    columnHeaderClass: 'border-t-2 border-t-rose-600',
  },
  en_progreso: {
    label: 'En progreso',
    textClass: 'text-amber-800',
    swatchClass: 'bg-amber-500',
    columnHeaderClass: 'border-t-2 border-t-amber-500',
  },
  resuelto: {
    label: 'Resuelto',
    textClass: 'text-emerald-800',
    swatchClass: 'bg-emerald-600',
    columnHeaderClass: 'border-t-2 border-t-emerald-600',
  },
};

export const STAY_STATUS_META: Record<StayStatus, { label: string; textClass: string; swatchClass: string }> = {
  reservada: { label: 'Reservada', textClass: 'text-sky-800', swatchClass: 'bg-sky-600' },
  en_casa: { label: 'En casa', textClass: 'text-emerald-800', swatchClass: 'bg-emerald-600' },
  finalizada: { label: 'Finalizada', textClass: 'text-slate-600', swatchClass: 'bg-slate-400' },
};

export const SURVEY_AREA_KEYS: SurveyAreaKey[] = [
  'limpieza',
  'recepcion',
  'alberca',
  'restaurantes',
  'mantenimiento',
];

export const SURVEY_AREA_LABELS: Record<SurveyAreaKey, string> = {
  limpieza: 'Limpieza',
  recepcion: 'Recepción',
  alberca: 'Alberca',
  restaurantes: 'Restaurantes',
  mantenimiento: 'Mantenimiento',
};

export const GUEST_REQUEST_TYPES: GuestRequestType[] = [
  'toallas',
  'ama_de_llaves',
  'mantenimiento',
  'cambio_habitacion',
  'extension_estancia',
  'late_checkout',
  'amenidades',
  'restaurantes',
  'transporte_equipaje',
  'objeto_olvidado',
  'queja',
  'otro',
];

export const GUEST_REQUEST_TYPE_META: Record<
  GuestRequestType,
  { label: string; textClass: string; swatchClass: string }
> = {
  toallas: { label: 'Toallas', textClass: 'text-sky-800', swatchClass: 'bg-sky-600' },
  ama_de_llaves: {
    label: 'Ama de llaves',
    textClass: 'text-cyan-800',
    swatchClass: 'bg-cyan-600',
  },
  mantenimiento: {
    label: 'Mantenimiento',
    textClass: 'text-orange-800',
    swatchClass: 'bg-orange-600',
  },
  cambio_habitacion: {
    label: 'Cambio de habitación',
    textClass: 'text-indigo-800',
    swatchClass: 'bg-indigo-600',
  },
  extension_estancia: {
    label: 'Extensión de estancia',
    textClass: 'text-teal-800',
    swatchClass: 'bg-teal-600',
  },
  late_checkout: {
    label: 'Late check-out',
    textClass: 'text-emerald-800',
    swatchClass: 'bg-emerald-600',
  },
  amenidades: {
    label: 'Amenidades / Ropa de cama',
    textClass: 'text-violet-800',
    swatchClass: 'bg-violet-600',
  },
  restaurantes: {
    label: 'Restaurantes / Room service',
    textClass: 'text-amber-900',
    swatchClass: 'bg-amber-600',
  },
  transporte_equipaje: {
    label: 'Botones / Transporte',
    textClass: 'text-blue-800',
    swatchClass: 'bg-blue-600',
  },
  objeto_olvidado: {
    label: 'Objeto olvidado',
    textClass: 'text-amber-800',
    swatchClass: 'bg-amber-500',
  },
  queja: { label: 'Queja', textClass: 'text-rose-800', swatchClass: 'bg-rose-600' },
  otro: { label: 'Otro', textClass: 'text-slate-700', swatchClass: 'bg-slate-500' },
};

export const FLOOR_LEVEL_LABELS: Record<FloorLevel, string> = {
  bajo: 'Piso bajo (1–8)',
  medio: 'Piso medio (9–14)',
  alto: 'Piso alto (15+)',
};

export function getFloorLevel(piso: number): FloorLevel {
  if (piso >= 15) return 'alto';
  if (piso >= 9) return 'medio';
  return 'bajo';
}

export function isRoomReady(status: RoomStatus): boolean {
  return status === 'limpia' || status === 'inspeccionada';
}

export function computeSurveyAverage(ratings: RoomSurveyRatings): number {
  const sum = SURVEY_AREA_KEYS.reduce((acc, k) => acc + ratings[k], 0);
  return Math.round((sum / SURVEY_AREA_KEYS.length) * 100) / 100;
}

export function formatRoomNumber(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{3}$/.test(trimmed)) {
    return `0${trimmed}`;
  }
  return trimmed;
}

export function compareRoomNumbers(a: string, b: string): number {
  const numA = Number(a);
  const numB = Number(b);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });
}

export function getShortCamaristaName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  return `${parts[0]} ${parts[1][0]}.`;
}

export function toLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toLocalIsoDate(dt);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / 86_400_000);
}

export function getDayOfWeekFromIso(dateIso: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

export const GUEST_PLAN_ORDER: GuestPlanType[] = [
  'all_inclusive',
  'ep',
  'elite',
  'elite_millonarios',
];

export const GUEST_PLAN_META: Record<
  GuestPlanType,
  {
    label: string;
    shortLabel: string;
    pool: 'standard' | 'elite';
    poolLabel: string;
    accentTextClass: string;
    benefitsSummary: string;
  }
> = {
  all_inclusive: {
    label: 'All Inclusive',
    shortLabel: 'All Inclusive',
    pool: 'standard',
    poolLabel: 'Estándar (AI / E.P.)',
    accentTextClass: 'text-teal-800',
    benefitsSummary: 'Reserva hoy y mañana · Cupo estándar (50%) + espacios Elite liberados el mismo día',
  },
  ep: {
    label: 'E.P.',
    shortLabel: 'E.P.',
    pool: 'standard',
    poolLabel: 'Estándar (AI / E.P.)',
    accentTextClass: 'text-sky-800',
    benefitsSummary: 'Reserva hoy y mañana · Cupo estándar (50%) + espacios Elite liberados el mismo día',
  },
  elite: {
    label: 'Elite',
    shortLabel: 'Elite',
    pool: 'elite',
    poolLabel: 'Elite / Millonarios',
    accentTextClass: 'text-amber-800',
    benefitsSummary: 'Reserva anticipada toda la semana (7 días, 1 por día) · Cupo exclusivo Elite (50%)',
  },
  elite_millonarios: {
    label: 'Elite Millonarios',
    shortLabel: 'Elite Millonarios',
    pool: 'elite',
    poolLabel: 'Elite / Millonarios',
    accentTextClass: 'text-amber-900',
    benefitsSummary: 'Reserva anticipada toda la semana (7 días, 1 por día) · Cupo exclusivo Elite (50%) y prioridad VIP',
  },
};

export const RESERVATION_STATUS_META: Record<
  RestaurantReservationStatus,
  { label: string; textClass: string; swatchClass: string }
> = {
  confirmada: { label: 'Confirmada', textClass: 'text-teal-800', swatchClass: 'bg-teal-600' },
  sentada: { label: 'En mesa', textClass: 'text-sky-800', swatchClass: 'bg-sky-600' },
  completada: { label: 'Completada', textClass: 'text-emerald-800', swatchClass: 'bg-emerald-600' },
  cancelada: { label: 'Cancelada', textClass: 'text-slate-500', swatchClass: 'bg-slate-400' },
};

export const WEEKDAY_SHORT_LABELS: string[] = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function isElitePlan(plan: GuestPlanType): boolean {
  return plan === 'elite' || plan === 'elite_millonarios';
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function formatMinutesToHHmm(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatTime12h(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  if (Number.isNaN(hRaw) || Number.isNaN(mRaw)) return hhmm;
  const suffix = hRaw >= 12 ? 'PM' : 'AM';
  const hour12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${hour12}:${String(mRaw).padStart(2, '0')} ${suffix}`;
}

export function generateRestaurantTimeSlots(
  restaurant: RestaurantConfig,
  override?: RestaurantDailyOverride | null
): string[] {
  const start = parseTimeToMinutes(restaurant.horaInicio);
  const end = parseTimeToMinutes(restaurant.horaFin);
  const step = Math.max(15, restaurant.intervaloMinutos || 30);
  const slotSet = new Set<string>();

  if (start <= end) {
    for (let t = start; t <= end; t += step) {
      slotSet.add(formatMinutesToHHmm(t));
    }
  }

  if (override?.horariosAdicionales) {
    for (const extra of override.horariosAdicionales) {
      if (/^\d{2}:\d{2}$/.test(extra)) {
        slotSet.add(extra);
      }
    }
  }

  return Array.from(slotSet).sort((a, b) => parseTimeToMinutes(a) - parseTimeToMinutes(b));
}

export function canPlanBookDate(
  plan: GuestPlanType,
  fecha: string,
  todayIso: string,
  rules: RestaurantReservationRules
): { allowed: boolean; reason?: string; diffDays: number } {
  const diffDays = diffDaysIso(todayIso, fecha);
  if (diffDays < 0) {
    return { allowed: false, reason: 'No es posible reservar en fechas pasadas.', diffDays };
  }
  if (isElitePlan(plan)) {
    if (diffDays > rules.maxDiasAnticipacionElite) {
      return {
        allowed: false,
        reason: `Huéspedes Elite pueden reservar hasta con ${rules.maxDiasAnticipacionElite + 1} días de ventana semanal.`,
        diffDays,
      };
    }
    return { allowed: true, diffDays };
  }

  if (diffDays > rules.maxDiasAnticipacionEstandar) {
    return {
      allowed: false,
      reason:
        rules.maxDiasAnticipacionEstandar === 1
          ? 'Huéspedes All Inclusive y E.P. solo pueden reservar para hoy y mañana.'
          : `Huéspedes All Inclusive y E.P. pueden reservar con máximo ${rules.maxDiasAnticipacionEstandar} días de anticipación.`,
      diffDays,
    };
  }
  return { allowed: true, diffDays };
}

export function computeSlotAvailability(params: {
  restaurant: RestaurantConfig;
  fecha: string;
  hora: string;
  reservations: RestaurantReservation[];
  override?: RestaurantDailyOverride | null;
  rules: RestaurantReservationRules;
  todayIso: string;
}): SlotAvailability {
  const { restaurant, fecha, hora, reservations, override } = params;
  const dow = getDayOfWeekFromIso(fecha);
  const isDayOpen = override
    ? override.abierto
    : restaurant.activo && restaurant.diasOperacion.includes(dow);
  const isSlotOpen = isDayOpen && !(override?.turnosCerrados.includes(hora) ?? false);

  const extra = override?.turnosExtra[hora];
  const extraTotal = (extra?.estandarExtra ?? 0) + (extra?.eliteExtra ?? 0);
  const totalCap = Math.max(0, restaurant.capacidadPorTurno + extraTotal);
  const standardCap = totalCap;
  const eliteCap = totalCap;

  let usedStandard = 0;
  let usedElite = 0;
  for (const res of reservations) {
    if (
      res.restaurantId === restaurant.id &&
      res.fecha === fecha &&
      res.hora === hora &&
      res.estado !== 'cancelada'
    ) {
      if (isElitePlan(res.plan)) {
        usedElite += res.personas;
      } else {
        usedStandard += res.personas;
      }
    }
  }

  const totalUsed = usedStandard + usedElite;
  const totalRemaining = isSlotOpen ? Math.max(0, totalCap - totalUsed) : 0;
  const ownStandardRemaining = totalRemaining;
  const ownEliteRemaining = totalRemaining;
  const releasedEliteForStandard = 0;

  // Full 20/15 slot capacity is always open for every plan allowed on the selected date
  // (All Inclusive & E.P.: today and tomorrow; Elite & Elite Millonarios: full week including following days)
  const availableForStandard = isSlotOpen ? totalRemaining : 0;
  const availableForElite = isSlotOpen ? totalRemaining : 0;

  return {
    hora,
    isDayOpen,
    isSlotOpen,
    standardCap,
    eliteCap,
    totalCap,
    usedStandard,
    usedElite,
    totalUsed,
    totalRemaining,
    ownStandardRemaining,
    ownEliteRemaining,
    releasedEliteForStandard,
    availableForStandard,
    availableForElite,
  };
}

// --- Tolerant Guest / Companion Name Verification (ignores accents, case, minor spelling errors) ---
const NAME_STOP_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'do']);

function normalizePersonName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function phoneticNormalizeEs(token: string): string {
  return token
    .replace(/^h/, '')
    .replace(/h/g, '')
    .replace(/v/g, 'b')
    .replace(/z/g, 's')
    .replace(/c([ei])/g, 's$1')
    .replace(/ll/g, 'y')
    .replace(/qu/g, 'k')
    .replace(/k/g, 'c')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function tokensFuzzyMatch(inputToken: string, registeredToken: string): boolean {
  if (inputToken === registeredToken) return true;
  if (inputToken.length < 3 || registeredToken.length < 3) {
    return inputToken === registeredToken;
  }

  // Phonetic Spanish equivalence (e.g. Gutierez / Gutierrez, Ramires / Ramirez, Bega / Vega)
  const phonA = phoneticNormalizeEs(inputToken);
  const phonB = phoneticNormalizeEs(registeredToken);
  if (phonA === phonB && phonA.length >= 3) return true;

  const maxLen = Math.max(inputToken.length, registeredToken.length);
  const minLen = Math.min(inputToken.length, registeredToken.length);

  // Prefix tolerance for slightly shortened names (min 4 chars, e.g. "Alej" -> "Alejandro" only when paired, handled safely)
  if (minLen >= 5 && (registeredToken.startsWith(inputToken) || inputToken.startsWith(registeredToken))) {
    return true;
  }

  const dist = levenshteinDistance(inputToken, registeredToken);
  const phonDist = levenshteinDistance(phonA, phonB);
  const bestDist = Math.min(dist, phonDist);

  if (maxLen <= 4) return bestDist <= 1 && minLen >= 3;
  if (maxLen <= 7) return bestDist <= 1 || (phonDist <= 1 && maxLen >= 5);
  return bestDist <= 2;
}

/**
 * Checks whether an entered guest name matches any registered name on a room's check-in
 * (primary guest or any companion), ignoring accents, casing, middle names, word order,
 * and minor spelling typos. Returns the canonical matched name or null.
 */
export function matchGuestNameAgainstCheckIn(
  inputName: string,
  registeredNames: string[]
): string | null {
  const normInput = normalizePersonName(inputName);
  if (normInput.length < 3) return null;

  const inputTokens = normInput
    .split(' ')
    .filter((t) => t.length > 0 && !NAME_STOP_WORDS.has(t));
  if (inputTokens.length === 0) return null;

  for (const registered of registeredNames) {
    const normReg = normalizePersonName(registered);
    if (!normReg) continue;

    // 1. Direct normalized exact match
    if (normInput === normReg) return registered;

    // 2. Full-string fuzzy match (handles missing spaces, accents, or typos across full name)
    const fullMaxDist = Math.min(3, Math.max(1, Math.floor(normReg.length * 0.22)));
    if (
      normInput.length >= 4 &&
      levenshteinDistance(normInput, normReg) <= fullMaxDist
    ) {
      return registered;
    }

    const regTokens = normReg
      .split(' ')
      .filter((t) => t.length > 0 && !NAME_STOP_WORDS.has(t));
    if (regTokens.length === 0) continue;

    // 3. Single-word input (e.g. just surname "Morales" or first name "Sofia"):
    // require >= 4 chars and strict/1-typo match to avoid overly broad false positives
    if (inputTokens.length === 1) {
      const single = inputTokens[0];
      if (single.length < 4) continue;
      const matched = regTokens.some((rt) => {
        if (single === rt) return true;
        if (phoneticNormalizeEs(single) === phoneticNormalizeEs(rt)) return true;
        if (Math.max(single.length, rt.length) >= 5) {
          return levenshteinDistance(single, rt) <= 1;
        }
        return false;
      });
      if (matched) return registered;
      continue;
    }

    // 4. Multi-word input (e.g. "Carlos Vega" for "Carlos Eduardo Vega", or with typos/swapped order)
    const usedRegIdx = new Set<number>();
    let matchedCount = 0;
    for (const inTok of inputTokens) {
      const foundIdx = regTokens.findIndex(
        (rt, idx) => !usedRegIdx.has(idx) && tokensFuzzyMatch(inTok, rt)
      );
      if (foundIdx !== -1) {
        usedRegIdx.add(foundIdx);
        matchedCount += 1;
      }
    }

    // All typed words matched registered tokens, OR at least 2 distinct words matched >= 66% of typed words
    if (
      matchedCount === inputTokens.length ||
      (matchedCount >= 2 && matchedCount / inputTokens.length >= 0.66)
    ) {
      return registered;
    }
  }

  return null;
}

