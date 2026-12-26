import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Grid2x2,
  Layers,
  Map as MapIcon,
  MapPin,
  Pencil,
  Phone,
  PhoneOff,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useHotelOps } from '../context/HotelOpsContext';
import {
  findRoomSection,
  FLOOR_PLAN_SECTIONS,
  type FloorPlanSection,
} from '../data/floorPlanLayouts';
import {
  addDailyCallDoc,
  clearDailyCallsDocs,
  DAILY_CALL_LIMITS,
  deleteDailyCallDoc,
  subscribeToCallsByDate,
  updateDailyCallDoc,
  type DailyCallItem,
  type DailyCallStatus,
} from '../services/dailyCallService';
import { RESORT_MAP_IMAGE_PATH } from '../services/hotelOpsRepository';
import type { Room } from '../types/hotelOps';
import { compareRoomNumbers, formatRoomNumber, toLocalIsoDate } from '../types/hotelOps';

const PREFERRED_VIEW_ORDER: Record<string, string[]> = {
  'Torre El Moro': ['Alberca Gruta', 'La Concha', 'Alberca Moro'],
  'Lateral C': ['Alberca Castilla', 'Nivel playa', 'Alberca Moro'],
};

type PlanDisplayMode = 'elevation' | 'floor';
type CallListFilter = 'todas' | DailyCallStatus;

interface CallAreaGroup {
  id: string;
  hotelLabel: string;
  label: string;
  items: DailyCallItem[];
  pendingCount: number;
  orderIndex: number;
}

const FLOOR_PLAN_SECTION_ORDER = new Map<string, number>(
  FLOOR_PLAN_SECTIONS.map((sec, idx) => [sec.id, idx])
);

function countSectionRooms(section: FloorPlanSection): number {
  let count = 0;
  for (const wing of section.wings) {
    for (const row of wing.rows) {
      for (const cell of row.cells) {
        if (cell !== null && cell !== 'E') count += 1;
      }
    }
  }
  return count;
}

function formatSpanishDate(isoDate: string): string {
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    return new Intl.DateTimeFormat('es-MX', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(y, m - 1, d));
  } catch {
    return isoDate;
  }
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalIsoDate(dt);
}

interface EditCallDraft {
  id: string;
  roomNumber: string;
  fecha: string;
  estado: DailyCallStatus;
  nota: string;
}

export function FloorPlanView({
  ownerId,
  onGoToCatalog,
}: {
  ownerId: string;
  onGoToCatalog?: () => void;
}) {
  const { hotels, rooms, loading, error, reload, hotelById } = useHotelOps();

  const [todayIso, setTodayIso] = useState<string>(() => toLocalIsoDate(new Date()));
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalIsoDate(new Date()));

  // Track midnight rollover cleanly; only auto-advance if user was viewing "today"
  useEffect(() => {
    const checkDateRollover = () => {
      const current = toLocalIsoDate(new Date());
      setTodayIso((prevToday) => {
        if (prevToday === current) return prevToday;
        setSelectedDate((prevSelected) => (prevSelected === prevToday ? current : prevSelected));
        return current;
      });
    };
    const intervalId = window.setInterval(checkDateRollover, 60_000);
    window.addEventListener('focus', checkDateRollover);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', checkDateRollover);
    };
  }, []);

  const isViewingToday = selectedDate === todayIso;

  // Day-scoped call list persisted in Firestore
  const [dailyCalls, setDailyCalls] = useState<DailyCallItem[]>([]);
  const [callsError, setCallsError] = useState<string | null>(null);
  const [callListFilter, setCallListFilter] = useState<CallListFilter>('todas');
  const [callPanelOpen, setCallPanelOpen] = useState<boolean>(true);
  const [copiedNumbers, setCopiedNumbers] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [editingDraft, setEditingDraft] = useState<EditCallDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const inFlightRoomIdsRef = useRef<Set<string>>(new Set());
  const callListSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!ownerId || !selectedDate) return;
    setCallsError(null);
    setEditingDraft(null);
    setEditError(null);
    setConfirmClearAll(false);

    const unsubscribe = subscribeToCallsByDate(
      ownerId,
      selectedDate,
      (items) => {
        setDailyCalls(items);
      },
      () => {
        setCallsError('No se pudo sincronizar la lista de llamadas de esta fecha.');
      }
    );
    return unsubscribe;
  }, [ownerId, selectedDate]);

  const callByRoomId = useMemo(() => {
    const map = new Map<string, DailyCallItem>();
    for (const item of dailyCalls) {
      map.set(item.roomId, item);
    }
    return map;
  }, [dailyCalls]);

  const pendingCallsCount = useMemo(
    () => dailyCalls.filter((c) => c.estado === 'pendiente').length,
    [dailyCalls]
  );
  const answeredCallsCount = useMemo(
    () => dailyCalls.filter((c) => c.estado === 'respondio').length,
    [dailyCalls]
  );
  const unansweredCallsCount = useMemo(
    () => dailyCalls.filter((c) => c.estado === 'no_respondio').length,
    [dailyCalls]
  );

  const filteredCalls = useMemo(() => {
    if (callListFilter === 'todas') return dailyCalls;
    return dailyCalls.filter((c) => c.estado === callListFilter);
  }, [dailyCalls, callListFilter]);

  const callsByArea = useMemo<CallAreaGroup[]>(() => {
    const groups = new Map<string, CallAreaGroup>();
    for (const item of filteredCalls) {
      const section = findRoomSection(item.roomNumber);
      const groupId = section ? section.id : 'otras';
      let group = groups.get(groupId);
      if (!group) {
        group = {
          id: groupId,
          hotelLabel: section ? (section.hotelId === 'castilla' ? 'Castilla' : 'Moro') : 'Otro',
          label: section ? section.title : 'Otras habitaciones',
          items: [],
          pendingCount: 0,
          orderIndex: section ? (FLOOR_PLAN_SECTION_ORDER.get(section.id) ?? 999) : 1000,
        };
        groups.set(groupId, group);
      }
      group.items.push(item);
      if (item.estado === 'pendiente') {
        group.pendingCount += 1;
      }
    }

    const sortedGroups = Array.from(groups.values()).sort((a, b) => a.orderIndex - b.orderIndex);
    for (const group of sortedGroups) {
      group.items.sort((a, b) => compareRoomNumbers(a.roomNumber, b.roomNumber));
    }
    return sortedGroups;
  }, [filteredCalls]);

  // Floor plan navigation state
  const [selectedHotelId, setSelectedHotelId] = useState<string>('castilla');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');
  const [displayMode, setDisplayMode] = useState<PlanDisplayMode>('elevation');
  const [selectedEdificio, setSelectedEdificio] = useState<string>('');
  const [selectedPiso, setSelectedPiso] = useState<string>('');
  const [showResortMap, setShowResortMap] = useState(false);

  // Global room locator search state
  const [roomSearchQuery, setRoomSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [locatedRoomId, setLocatedRoomId] = useState<string | null>(null);
  const [searchNotFound, setSearchNotFound] = useState<string | null>(null);
  const roomCellRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const activeHotelId = hotels.some((h) => h.id === selectedHotelId)
    ? selectedHotelId
    : hotels[0]?.id ?? 'castilla';

  const roomByNumero = useMemo(() => {
    const map = new Map<string, Room>();
    for (const r of rooms) {
      map.set(r.numero.toLowerCase(), r);
    }
    return map;
  }, [rooms]);

  const roomById = useMemo(() => {
    const map = new Map<string, Room>();
    for (const r of rooms) {
      map.set(r.id, r);
    }
    return map;
  }, [rooms]);

  const hotelSections = useMemo(
    () => FLOOR_PLAN_SECTIONS.filter((sec) => sec.hotelId === activeHotelId),
    [activeHotelId]
  );

  const visibleSections = useMemo(() => {
    if (selectedSectionId === 'all') return hotelSections;
    return hotelSections.filter((sec) => sec.id === selectedSectionId);
  }, [hotelSections, selectedSectionId]);

  const roomsForHotel = useMemo(
    () => rooms.filter((r) => r.hotelId === activeHotelId),
    [rooms, activeHotelId]
  );

  const edificioOptions = useMemo(
    () =>
      Array.from(new Set(roomsForHotel.map((r) => r.edificio))).sort((a, b) =>
        a.localeCompare(b, 'es')
      ),
    [roomsForHotel]
  );

  const activeEdificio = edificioOptions.includes(selectedEdificio)
    ? selectedEdificio
    : edificioOptions[0] ?? '';

  const pisoOptions = useMemo(
    () =>
      Array.from(
        new Set(
          roomsForHotel.filter((r) => r.edificio === activeEdificio).map((r) => r.piso)
        )
      ).sort((a, b) => a - b),
    [roomsForHotel, activeEdificio]
  );

  const activePiso = pisoOptions.some((p) => String(p) === selectedPiso)
    ? selectedPiso
    : pisoOptions[0] !== undefined
      ? String(pisoOptions[0])
      : '';

  const floorRooms = useMemo(() => {
    if (!activeEdificio || activePiso === '') return [];
    const pisoNum = Number.parseInt(activePiso, 10);
    return roomsForHotel
      .filter((r) => r.edificio === activeEdificio && r.piso === pisoNum)
      .sort((a, b) => compareRoomNumbers(a.numero, b.numero));
  }, [roomsForHotel, activeEdificio, activePiso]);

  const roomsByVista = useMemo(() => {
    const map = new Map<string, Room[]>();
    for (const room of floorRooms) {
      const existing = map.get(room.vista);
      if (existing) existing.push(room);
      else map.set(room.vista, [room]);
    }
    const preferred = PREFERRED_VIEW_ORDER[activeEdificio] ?? [];
    const entries = Array.from(map.entries()).map(([vista, list]) => ({
      vista,
      rooms: [...list].sort((a, b) => compareRoomNumbers(a.numero, b.numero)),
    }));
    entries.sort((a, b) => {
      const idxA = preferred.indexOf(a.vista);
      const idxB = preferred.indexOf(b.vista);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.vista.localeCompare(b.vista, 'es');
    });
    return entries;
  }, [floorRooms, activeEdificio]);

  const locatedRoom = useMemo(
    () => (locatedRoomId ? roomById.get(locatedRoomId) ?? null : null),
    [roomById, locatedRoomId]
  );

  const searchMatches = useMemo(() => {
    const rawQuery = roomSearchQuery.trim();
    if (!rawQuery) return [];
    const query = rawQuery.toLowerCase();
    const padded = formatRoomNumber(rawQuery).toLowerCase();
    const exact: Room[] = [];
    const prefix: Room[] = [];
    const partial: Room[] = [];

    for (const r of rooms) {
      const num = r.numero.toLowerCase();
      if (num === query || num === padded) {
        exact.push(r);
      } else if (num.startsWith(query) || num.startsWith(padded)) {
        prefix.push(r);
      } else if (num.includes(query)) {
        partial.push(r);
      }
    }

    prefix.sort((a, b) => compareRoomNumbers(a.numero, b.numero));
    partial.sort((a, b) => compareRoomNumbers(a.numero, b.numero));
    return [...exact, ...prefix, ...partial].slice(0, 8);
  }, [rooms, roomSearchQuery]);

  const locateRoom = (room: Room) => {
    const section = findRoomSection(room.numero);
    setSelectedHotelId(section?.hotelId ?? room.hotelId);
    setSelectedSectionId(section?.id ?? 'all');
    setSelectedEdificio(room.edificio);
    setSelectedPiso(String(room.piso));
    setLocatedRoomId(room.id);
    setRoomSearchQuery(room.numero);
    setSearchFocused(false);
    setSearchNotFound(null);
  };

  const handleRoomToggleForCall = async (room: Room) => {
    if (!ownerId || inFlightRoomIdsRef.current.has(room.id)) return;
    setCallsError(null);

    const existing = callByRoomId.get(room.id);
    inFlightRoomIdsRef.current.add(room.id);

    try {
      if (!existing) {
        await addDailyCallDoc(ownerId, room.id, room.numero, selectedDate);
        setCallPanelOpen(true);
      } else if (existing.estado === 'pendiente') {
        await deleteDailyCallDoc(existing.id);
      } else {
        // Answered or unanswered call: reveal panel so recorded results aren't accidentally erased
        setCallPanelOpen(true);
        setCallListFilter('todas');
        callListSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } catch {
      setCallsError(`No se pudo actualizar la habitación ${room.numero} en la lista.`);
    } finally {
      inFlightRoomIdsRef.current.delete(room.id);
    }
  };

  const handleSetCallStatus = async (item: DailyCallItem, nextStatus: DailyCallStatus) => {
    if (item.estado === nextStatus) return;
    setCallsError(null);
    try {
      await updateDailyCallDoc(item.id, { estado: nextStatus });
    } catch {
      setCallsError(`No se pudo cambiar el estado de la habitación ${item.roomNumber}.`);
    }
  };

  const startEditCall = (item: DailyCallItem) => {
    setEditError(null);
    setEditingDraft({
      id: item.id,
      roomNumber: item.roomNumber,
      fecha: item.fecha,
      estado: item.estado,
      nota: item.nota,
    });
  };

  const handleSaveEditCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    setEditError(null);

    const paddedNum = formatRoomNumber(editingDraft.roomNumber.trim());
    const matchedRoom = roomByNumero.get(paddedNum.toLowerCase());
    if (!matchedRoom) {
      setEditError(`La habitación "${editingDraft.roomNumber.trim()}" no existe en el catálogo.`);
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(editingDraft.fecha)) {
      setEditError('Selecciona una fecha válida.');
      return;
    }

    if (
      editingDraft.fecha === selectedDate &&
      dailyCalls.some((c) => c.id !== editingDraft.id && c.roomId === matchedRoom.id)
    ) {
      setEditError(`La habitación ${matchedRoom.numero} ya está en la lista de ese día.`);
      return;
    }

    setSavingEdit(true);
    try {
      await updateDailyCallDoc(editingDraft.id, {
        roomId: matchedRoom.id,
        roomNumber: matchedRoom.numero,
        fecha: editingDraft.fecha,
        estado: editingDraft.estado,
        nota: editingDraft.nota.trim(),
      });
      setEditingDraft(null);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'No se pudieron guardar los cambios del registro.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteCall = async (item: DailyCallItem) => {
    setCallsError(null);
    if (editingDraft?.id === item.id) {
      setEditingDraft(null);
    }
    try {
      await deleteDailyCallDoc(item.id);
    } catch {
      setCallsError(`No se pudo quitar la habitación ${item.roomNumber} de la lista.`);
    }
  };

  const handleClearAllCalls = async () => {
    setCallsError(null);
    try {
      await clearDailyCallsDocs(dailyCalls.map((c) => c.id));
      setEditingDraft(null);
      setConfirmClearAll(false);
    } catch {
      setCallsError('No se pudo limpiar la lista de llamadas de esta fecha.');
    }
  };

  const handleCopyNumbers = async () => {
    if (callsByArea.length === 0) return;
    const listToCopy = callsByArea
      .map((group) => `${group.label}: ${group.items.map((c) => c.roomNumber).join(', ')}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(listToCopy);
      setCopiedNumbers(true);
      window.setTimeout(() => setCopiedNumbers(false), 1800);
    } catch {
      setCallsError('No se pudieron copiar los números al portapapeles.');
    }
  };

  const handleRoomSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = roomSearchQuery.trim();
    if (!trimmed) {
      setLocatedRoomId(null);
      setSearchNotFound(null);
      return;
    }
    const padded = formatRoomNumber(trimmed).toLowerCase();
    const exact = rooms.find(
      (r) => r.numero.toLowerCase() === trimmed.toLowerCase() || r.numero.toLowerCase() === padded
    );
    const target = exact ?? searchMatches[0] ?? null;
    if (target) {
      locateRoom(target);
    } else {
      setLocatedRoomId(null);
      setSearchNotFound(trimmed);
      setSearchFocused(false);
    }
  };

  useEffect(() => {
    if (!locatedRoomId) return;
    const frameId = window.requestAnimationFrame(() => {
      const el = roomCellRefs.current.get(locatedRoomId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [locatedRoomId, activeHotelId, selectedSectionId, displayMode, activeEdificio, activePiso]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 bg-white border border-slate-200 rounded-xl" />
        <div className="h-14 bg-white border border-slate-200 rounded-xl" />
        <div className="h-96 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-4">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
        <p className="text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reintentar
        </button>
      </div>
    );
  }

  const activeHotel = hotelById.get(activeHotelId) ?? null;
  const locatedCall = locatedRoom ? callByRoomId.get(locatedRoom.id) ?? null : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Plano de Habitaciones
          </h2>
          <p className="text-sm text-slate-600">
            Selecciona habitaciones para guardar la lista de llamadas por día y registrar si
            respondieron o no.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCallPanelOpen((v) => !v)}
            className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
              dailyCalls.length > 0
                ? 'bg-teal-800 text-white border-teal-900 hover:bg-teal-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            <span>
              Llamadas {isViewingToday ? 'hoy' : selectedDate} ({dailyCalls.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowResortMap(true)}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <MapIcon className="w-4 h-4" />
            Mapa del complejo
          </button>
        </div>
      </div>

      {/* Inline Action Error Banner */}
      {callsError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-900">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            {callsError}
          </span>
          <button
            type="button"
            onClick={() => setCallsError(null)}
            aria-label="Cerrar aviso"
            className="p-1 text-rose-700 hover:text-rose-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Day-Scoped Call List Panel with Date Switcher */}
      {callPanelOpen && (
        <section
          ref={callListSectionRef}
          aria-label="Lista de llamadas por día"
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
        >
          {/* Top Bar: Title + Date Selector + Actions */}
          <div className="px-3.5 sm:px-5 py-3.5 border-b border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <h3 className="text-sm font-bold text-slate-900 leading-snug">
                  <span>Lista de llamadas</span>
                  <span className="text-slate-400 font-normal mx-1.5">·</span>
                  <span className="font-semibold text-slate-700 whitespace-nowrap">
                    {isViewingToday ? 'Hoy, ' : ''}
                    {formatSpanishDate(selectedDate)}
                  </span>
                </h3>
                {dailyCalls.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Sin habitaciones guardadas en esta fecha
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="whitespace-nowrap">{pendingCallsCount} pend.</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{answeredCallsCount} sí respondieron</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{unansweredCallsCount} no respondieron</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:shrink-0">
              {/* Date Picker Navigation */}
              <div className="inline-flex items-center justify-between gap-1 bg-slate-50 border border-slate-200 rounded-lg p-0.5 w-full sm:w-auto min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
                  aria-label="Ver día anterior"
                  className="p-1.5 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 shrink-0 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  aria-label="Seleccionar fecha de lista de llamadas"
                  className="h-8 px-2 bg-transparent font-mono text-xs font-semibold text-slate-800 text-center focus:outline-none min-w-0 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
                  aria-label="Ver día siguiente"
                  className="p-1.5 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 shrink-0 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {!isViewingToday && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayIso)}
                  className="h-9 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  Ir a hoy
                </button>
              )}

              {dailyCalls.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyNumbers()}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedNumbers ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        Copiados
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar
                      </>
                    )}
                  </button>

                  {confirmClearAll ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleClearAllCalls()}
                        className="h-9 px-3 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 cursor-pointer"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="h-9 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-rose-700 hover:bg-rose-50 hover:border-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Limpiar
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {dailyCalls.length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-slate-500">
              Haz clic en cualquier habitación del plano inferior para agregarla a la lista de{' '}
              <strong className="text-slate-700">
                {isViewingToday ? 'hoy' : formatSpanishDate(selectedDate)}
              </strong>
              . Cada día se guarda por separado y puedes consultar o editar cualquier fecha.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {/* Outcome Filter Tabs */}
              <div className="px-3.5 sm:px-5 py-2.5 bg-slate-50/70 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'todas', label: `Todas (${dailyCalls.length})` },
                    { id: 'pendiente', label: `Pendientes (${pendingCallsCount})` },
                    { id: 'respondio', label: `Sí respondieron (${answeredCallsCount})` },
                    { id: 'no_respondio', label: `No respondieron (${unansweredCallsCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCallListFilter(tab.id)}
                    className={`min-h-[34px] sm:h-7 px-2.5 rounded-lg sm:rounded-md text-[11px] sm:text-xs font-semibold text-center whitespace-nowrap truncate transition-colors cursor-pointer ${
                      callListFilter === tab.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredCalls.length === 0 ? (
                <p className="px-5 py-5 text-xs text-slate-500 text-center">
                  No hay habitaciones en este filtro.
                </p>
              ) : (
                <div className="max-h-[28rem] overflow-y-auto divide-y divide-slate-200">
                  {callsByArea.map((group) => (
                    <div key={group.id}>
                      <div className="sticky top-0 z-10 px-3.5 sm:px-5 py-2 bg-slate-100/95 backdrop-blur-xs border-b border-slate-200 flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                              group.hotelLabel === 'Castilla'
                                ? 'bg-sky-100 text-sky-900'
                                : group.hotelLabel === 'Moro'
                                  ? 'bg-teal-100 text-teal-900'
                                  : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {group.hotelLabel}
                          </span>
                          <span className="text-xs font-bold text-slate-800 truncate">
                            {group.label}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 shrink-0 whitespace-nowrap">
                          {group.items.length} hab.
                          {callListFilter === 'todas' && group.pendingCount > 0
                            ? ` · ${group.pendingCount} pend.`
                            : ''}
                        </span>
                      </div>

                      <ul className="divide-y divide-slate-100">
                        {group.items.map((item) => {
                          const roomObj = roomById.get(item.roomId) ?? null;
                          const hotelName = roomObj
                            ? hotelById.get(roomObj.hotelId)?.nombre ?? roomObj.hotelId
                            : '';
                    const isEditing = editingDraft?.id === item.id;

                    if (isEditing && editingDraft) {
                      return (
                        <li key={item.id} className="px-4 sm:px-5 py-3.5 bg-slate-50">
                          <form onSubmit={handleSaveEditCall} className="space-y-3">
                            {editError && (
                              <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                                {editError}
                              </p>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              <div className="space-y-1">
                                <label className="block text-[11px] font-semibold text-slate-600">
                                  Habitación
                                </label>
                                <input
                                  type="text"
                                  value={editingDraft.roomNumber}
                                  onChange={(e) =>
                                    setEditingDraft((d) =>
                                      d ? { ...d, roomNumber: e.target.value } : d
                                    )
                                  }
                                  placeholder="Ej. 2058 o 0416"
                                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-xs font-semibold text-slate-900 focus:border-teal-700 focus:outline-none"
                                  required
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="block text-[11px] font-semibold text-slate-600">
                                  Fecha
                                </label>
                                <input
                                  type="date"
                                  value={editingDraft.fecha}
                                  onChange={(e) =>
                                    setEditingDraft((d) =>
                                      d ? { ...d, fecha: e.target.value } : d
                                    )
                                  }
                                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                                  required
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="block text-[11px] font-semibold text-slate-600">
                                  Resultado
                                </label>
                                <select
                                  value={editingDraft.estado}
                                  onChange={(e) =>
                                    setEditingDraft((d) =>
                                      d
                                        ? { ...d, estado: e.target.value as DailyCallStatus }
                                        : d
                                    )
                                  }
                                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                                >
                                  <option value="pendiente">Pendiente</option>
                                  <option value="respondio">Sí respondió</option>
                                  <option value="no_respondio">No respondió</option>
                                </select>
                              </div>

                              <div className="space-y-1">
                                <label className="block text-[11px] font-semibold text-slate-600">
                                  Nota
                                </label>
                                <input
                                  type="text"
                                  maxLength={DAILY_CALL_LIMITS.maxNoteLength}
                                  value={editingDraft.nota}
                                  onChange={(e) =>
                                    setEditingDraft((d) =>
                                      d ? { ...d, nota: e.target.value } : d
                                    )
                                  }
                                  placeholder="Observación breve..."
                                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDraft(null);
                                  setEditError(null);
                                }}
                                className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="submit"
                                disabled={savingEdit}
                                className="h-8 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                              >
                                {savingEdit ? 'Guardando...' : 'Guardar cambios'}
                              </button>
                            </div>
                          </form>
                        </li>
                      );
                    }

                    const isAnswered = item.estado === 'respondio';
                    const isUnanswered = item.estado === 'no_respondio';

                    return (
                      <li
                        key={item.id}
                        className={`px-3.5 sm:px-5 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-3 min-w-0 transition-colors ${
                          isAnswered
                            ? 'bg-emerald-50/35'
                            : isUnanswered
                              ? 'bg-rose-50/35'
                              : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0 flex-1">
                          <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (roomObj) locateRoom(roomObj);
                              }}
                              title="Ubicar en el plano"
                              className={`h-9 min-w-[58px] px-2.5 rounded-lg border font-mono text-sm font-bold tabular-nums shrink-0 transition-colors cursor-pointer ${
                                isAnswered
                                  ? 'bg-emerald-50 border-emerald-500 text-emerald-900 hover:bg-emerald-100'
                                  : isUnanswered
                                    ? 'bg-rose-50 border-rose-400 text-rose-900 hover:bg-rose-100'
                                    : 'bg-teal-700 border-teal-800 text-white hover:bg-teal-800'
                              }`}
                            >
                              {item.roomNumber}
                            </button>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-xs font-semibold text-slate-900 leading-snug lg:truncate">
                                {roomObj
                                  ? `${hotelName} · ${roomObj.edificio} · Piso ${roomObj.piso} · ${roomObj.vista}`
                                  : `Habitación ${item.roomNumber}`}
                              </p>
                              {item.nota ? (
                                <p className="text-xs text-slate-600 break-words">{item.nota}</p>
                              ) : (
                                <p className="text-[11px] text-slate-400">Sin nota</p>
                              )}
                            </div>
                          </div>

                          {/* Mobile quick edit/delete pinned cleanly beside room header */}
                          <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-0.5 lg:hidden">
                            <button
                              type="button"
                              onClick={() => startEditCall(item)}
                              aria-label={`Editar llamada de habitación ${item.roomNumber}`}
                              title="Editar"
                              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCall(item)}
                              aria-label={`Quitar habitación ${item.roomNumber} de la lista`}
                              title="Eliminar"
                              className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 w-full lg:w-auto lg:shrink-0 min-w-0">
                          {/* Outcome Segmented Controls */}
                          <div
                            className="grid grid-cols-3 lg:inline-flex w-full lg:w-auto p-1 bg-slate-100 rounded-lg border border-slate-200 gap-1 min-w-0"
                            role="group"
                            aria-label={`Resultado de llamada habitación ${item.roomNumber}`}
                          >
                            <button
                              type="button"
                              onClick={() => void handleSetCallStatus(item, 'pendiente')}
                              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 min-h-[44px] sm:min-h-[34px] lg:h-8 px-1 sm:px-2.5 py-1 sm:py-0 rounded-md text-[11px] sm:text-xs font-semibold leading-tight text-center transition-colors min-w-0 cursor-pointer ${
                                item.estado === 'pendiente'
                                  ? 'bg-teal-700 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              <Phone className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                              <span className="max-w-full whitespace-nowrap">Pendiente</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSetCallStatus(item, 'respondio')}
                              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 min-h-[44px] sm:min-h-[34px] lg:h-8 px-1 sm:px-2.5 py-1 sm:py-0 rounded-md text-[11px] sm:text-xs font-semibold leading-tight text-center transition-colors min-w-0 cursor-pointer ${
                                isAnswered
                                  ? 'bg-emerald-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-emerald-800'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                              <span className="max-w-full whitespace-nowrap">Sí respondió</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSetCallStatus(item, 'no_respondio')}
                              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 min-h-[44px] sm:min-h-[34px] lg:h-8 px-1 sm:px-2.5 py-1 sm:py-0 rounded-md text-[11px] sm:text-xs font-semibold leading-tight text-center transition-colors min-w-0 cursor-pointer ${
                                isUnanswered
                                  ? 'bg-rose-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-rose-800'
                              }`}
                            >
                              <PhoneOff className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
                              <span className="max-w-full whitespace-nowrap">No respondió</span>
                            </button>
                          </div>

                          {/* Desktop inline edit/delete */}
                          <div className="hidden lg:flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditCall(item)}
                              aria-label={`Editar llamada de habitación ${item.roomNumber}`}
                              title="Editar"
                              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleDeleteCall(item)}
                              aria-label={`Quitar habitación ${item.roomNumber} de la lista`}
                              title="Eliminar"
                              className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Controls & Search */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        {/* Global Room Search Bar */}
        <div className="space-y-2.5 pb-4 border-b border-slate-100">
          <form onSubmit={handleRoomSearchSubmit} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={roomSearchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => {
                  window.setTimeout(() => setSearchFocused(false), 160);
                }}
                onChange={(e) => {
                  setRoomSearchQuery(e.target.value);
                  setSearchNotFound(null);
                  setSearchFocused(true);
                  if (!e.target.value.trim()) {
                    setLocatedRoomId(null);
                  }
                }}
                placeholder="Buscar habitación (ej. 2058, 1055, 0416, 1423, 2821)..."
                aria-label="Buscar habitación para ubicarla en el plano"
                className="w-full h-10 pl-9 pr-9 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-700 focus:outline-none"
              />
              {roomSearchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setRoomSearchQuery('');
                    setLocatedRoomId(null);
                    setSearchNotFound(null);
                  }}
                  aria-label="Limpiar búsqueda de habitación"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {/* Live Search Suggestions */}
              {searchFocused && roomSearchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                  {searchMatches.length === 0 ? (
                    <p className="px-3.5 py-3 text-xs text-slate-500">
                      Sin habitaciones con el número «{roomSearchQuery.trim()}».
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                      {searchMatches.map((match) => {
                        const matchHotel = hotelById.get(match.hotelId)?.nombre ?? match.hotelId;
                        const matchCall = callByRoomId.get(match.id);
                        return (
                          <li key={match.id}>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => locateRoom(match)}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                                    {match.numero}
                                  </span>
                                  <span className="text-xs text-slate-600 truncate">
                                    {matchHotel} · {match.edificio} · Piso {match.piso}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 truncate">
                                  Vista: {match.vista}
                                </p>
                              </div>
                              <span
                                className={`text-[11px] font-semibold shrink-0 ${
                                  matchCall?.estado === 'respondio'
                                    ? 'text-emerald-700'
                                    : matchCall?.estado === 'no_respondio'
                                      ? 'text-rose-700'
                                      : matchCall
                                        ? 'text-teal-800'
                                        : 'text-slate-500'
                                }`}
                              >
                                {matchCall?.estado === 'respondio'
                                  ? 'Sí respondió'
                                  : matchCall?.estado === 'no_respondio'
                                    ? 'No respondió'
                                    : matchCall
                                      ? 'Pendiente'
                                      : 'Ubicar'}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              Ubicar en plano
            </button>
          </form>

          {searchNotFound && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              No se encontró ninguna habitación cargada con el número{' '}
              <span className="font-mono font-semibold">{searchNotFound}</span>.
            </p>
          )}

          {locatedRoom && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5">
              <div className="flex items-start sm:items-center gap-2 text-xs text-slate-900">
                <MapPin className="w-4 h-4 text-slate-700 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  Habitación{' '}
                  <strong className="font-mono tabular-nums">{locatedRoom.numero}</strong> ·{' '}
                  <strong>
                    {hotelById.get(locatedRoom.hotelId)?.nombre ?? locatedRoom.hotelId}
                  </strong>{' '}
                  · {locatedRoom.edificio} · <strong>Piso {locatedRoom.piso}</strong> · Vista{' '}
                  <strong>{locatedRoom.vista}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleRoomToggleForCall(locatedRoom)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                    locatedCall?.estado === 'respondio'
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-500'
                      : locatedCall?.estado === 'no_respondio'
                        ? 'bg-rose-50 text-rose-900 border-rose-400'
                        : locatedCall
                          ? 'bg-teal-700 text-white border-teal-800 hover:bg-teal-800'
                          : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                  }`}
                >
                  <Phone className="w-3 h-3" />
                  {locatedCall?.estado === 'respondio'
                    ? 'Sí respondió'
                    : locatedCall?.estado === 'no_respondio'
                      ? 'No respondió'
                      : locatedCall
                        ? 'Quitar de la lista'
                        : `Agregar al ${isViewingToday ? 'día de hoy' : selectedDate}`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLocatedRoomId(null);
                    setRoomSearchQuery('');
                  }}
                  aria-label="Cerrar ubicación resaltada"
                  className="p-1 text-slate-600 hover:text-slate-950 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Hotel Selector + Display Mode Switcher */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {hotels.map((h) => {
              const isSelected = h.id === activeHotelId;
              const roomCount = rooms.filter((r) => r.hotelId === h.id).length;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    setSelectedHotelId(h.id);
                    setSelectedSectionId('all');
                    setSelectedEdificio('');
                    setSelectedPiso('');
                    setLocatedRoomId(null);
                  }}
                  className={`inline-flex items-center gap-2 h-10 px-4 rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>{h.nombre}</span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isSelected ? 'text-slate-300' : 'text-slate-400'
                    }`}
                  >
                    {roomCount}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start md:self-auto">
            <button
              type="button"
              onClick={() => setDisplayMode('elevation')}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                displayMode === 'elevation'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Plano completo
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('floor')}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                displayMode === 'floor'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Grid2x2 className="w-3.5 h-3.5" />
              Por piso
            </button>
          </div>
        </div>

        {/* Section Filter Pills (Elevation mode) */}
        {displayMode === 'elevation' && hotelSections.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSelectedSectionId('all')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedSectionId === 'all'
                  ? 'bg-teal-800 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Todos los planos ({hotelSections.length})
            </button>
            {hotelSections.map((sec) => {
              const isActive = selectedSectionId === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSelectedSectionId(sec.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-teal-800 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {sec.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* Building & Floor Selectors (Single Floor mode) */}
        {displayMode === 'floor' && (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-600">Edificio</label>
                <select
                  value={activeEdificio}
                  onChange={(e) => {
                    setSelectedEdificio(e.target.value);
                    setSelectedPiso('');
                  }}
                  disabled={edificioOptions.length === 0}
                  aria-label="Seleccionar edificio"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                >
                  {edificioOptions.map((ed) => (
                    <option key={ed} value={ed}>
                      {ed}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-600">Piso</label>
                <select
                  value={activePiso}
                  onChange={(e) => {
                    setSelectedPiso(e.target.value);
                  }}
                  disabled={pisoOptions.length === 0}
                  aria-label="Seleccionar piso"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
                >
                  {pisoOptions.map((p) => (
                    <option key={p} value={String(p)}>
                      Piso {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {pisoOptions.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <span className="text-[11px] font-medium text-slate-500 mr-1 shrink-0">Pisos:</span>
                {pisoOptions.map((p) => {
                  const isCurrent = String(p) === activePiso;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setSelectedPiso(String(p))}
                      className={`min-w-[38px] h-8 px-2.5 rounded-lg font-mono text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
                        isCurrent
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      P{p}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Minimal Architectural Legend */}
      <section
        aria-label="Leyenda del plano"
        className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600"
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-4 rounded-sm border border-slate-300 bg-white inline-block" />
            <span>Sin seleccionar</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-4 rounded-sm border border-teal-800 bg-teal-700 text-white inline-flex items-center justify-center">
              <Phone className="w-2.5 h-2.5" />
            </span>
            <span>Pendiente</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-4 rounded-sm border border-emerald-500 bg-emerald-50 text-emerald-800 inline-flex items-center justify-center">
              <Check className="w-2.5 h-2.5" />
            </span>
            <span>Sí respondió</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-4 rounded-sm border border-rose-400 bg-rose-50 text-rose-800 inline-flex items-center justify-center">
              <PhoneOff className="w-2.5 h-2.5" />
            </span>
            <span>No respondió</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 h-4 rounded-sm border border-dashed border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-400 inline-flex items-center justify-center">
              E
            </span>
            <span>Escaleras</span>
          </span>
        </div>

        <span className="font-mono text-xs text-slate-500 tabular-nums">
          {activeHotel?.nombre ?? activeHotelId} ·{' '}
          {displayMode === 'elevation'
            ? `${visibleSections.reduce((acc, s) => acc + countSectionRooms(s), 0)} hab.`
            : `${floorRooms.length} hab. en piso ${activePiso}`}
        </span>
      </section>

      {/* Main Content: Clean Schematic Elevation (No Image Background) */}
      {displayMode === 'elevation' ? (
        visibleSections.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
            <BedDouble className="w-9 h-9 text-slate-400 mx-auto" />
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="text-base font-bold text-slate-900">
                {activeHotel?.nombre ?? 'Este hotel'} aún no tiene plano esquemático cargado
              </h3>
              <p className="text-sm text-slate-600">
                Agrega habitaciones o selecciona Castilla o Moro para visualizar los planos limpios.
              </p>
            </div>
            {onGoToCatalog && (
              <button
                type="button"
                onClick={onGoToCatalog}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Ir al Catálogo de Habitaciones
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {visibleSections.map((section) => {
              const firstWingRows = section.wings[0]?.rows ?? [];
              const sectionRoomCount = countSectionRooms(section);
              return (
                <section
                  key={section.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
                >
                  {/* Section Title Bar */}
                  <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
                    <div className="space-y-0.5">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                        {section.title}
                      </h3>
                      {section.footnote && (
                        <p className="text-[11px] text-slate-500">{section.footnote}</p>
                      )}
                    </div>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {sectionRoomCount} habitaciones
                    </span>
                  </div>

                  {/* Pure Schematic Grid Surface (floor labels scroll together with rooms) */}
                  <div className="p-4 sm:p-5 overflow-x-auto bg-white">
                    <div className="inline-flex flex-col gap-1 min-w-max">
                      {/* Wing Header Row */}
                      <div className="flex items-end gap-5 pb-1.5">
                        {section.showFloorLabels && (
                          <div className="w-11 shrink-0 pr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center">
                            Piso
                          </div>
                        )}
                        {section.wings.map((wing) => (
                          <div
                            key={wing.id}
                            className="shrink-0"
                            style={{ width: `${wing.columns * 56 + (wing.columns - 1) * 4}px` }}
                          >
                            <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-1">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 truncate">
                                {wing.title}
                              </span>
                              {wing.subtitle && (
                                <span className="text-[10px] font-semibold text-teal-800 whitespace-nowrap">
                                  {wing.subtitle}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Floor Rows */}
                      {firstWingRows.map((_, rowIdx) => {
                        const piso = firstWingRows[rowIdx].piso;
                        return (
                          <div key={piso} className="flex items-center gap-5">
                            {section.showFloorLabels && (
                              <div className="w-11 h-9 shrink-0 pr-1 flex items-center justify-center font-mono text-xs font-bold text-slate-500 tabular-nums">
                                {piso}
                              </div>
                            )}

                            {section.wings.map((wing) => {
                              const row = wing.rows[rowIdx];
                              return (
                                <div
                                  key={`${wing.id}-${piso}`}
                                  className="flex items-center gap-1 shrink-0"
                                >
                                  {row.cells.map((cell, colIdx) => {
                                    if (cell === null) {
                                      return (
                                        <div
                                          key={`${wing.id}-${piso}-empty-${colIdx}`}
                                          className="w-[56px] h-9 shrink-0"
                                          aria-hidden="true"
                                        />
                                      );
                                    }

                                    if (cell === 'E') {
                                      return (
                                        <div
                                          key={`${wing.id}-${piso}-stair-${colIdx}`}
                                          title="Escaleras"
                                          className="w-[56px] h-9 shrink-0 rounded-md border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center font-mono text-xs font-bold text-slate-400 select-none"
                                        >
                                          E
                                        </div>
                                      );
                                    }

                                    const roomObj = roomByNumero.get(cell.toLowerCase()) ?? null;
                                    const callItem = roomObj
                                      ? callByRoomId.get(roomObj.id) ?? null
                                      : null;
                                    const isLocated =
                                      roomObj !== null && locatedRoomId === roomObj.id;
                                    const isPendingCall = callItem?.estado === 'pendiente';
                                    const isAnswered = callItem?.estado === 'respondio';
                                    const isUnanswered = callItem?.estado === 'no_respondio';

                                    return (
                                      <button
                                        key={`${wing.id}-${piso}-${cell}`}
                                        ref={(node) => {
                                          if (!roomObj) return;
                                          if (node) {
                                            roomCellRefs.current.set(roomObj.id, node);
                                          } else {
                                            roomCellRefs.current.delete(roomObj.id);
                                          }
                                        }}
                                        type="button"
                                        onClick={() => {
                                          if (roomObj) void handleRoomToggleForCall(roomObj);
                                        }}
                                        disabled={!roomObj}
                                        title={
                                          roomObj
                                            ? isAnswered
                                              ? `${roomObj.numero} · Sí respondió`
                                              : isUnanswered
                                                ? `${roomObj.numero} · No respondió`
                                                : isPendingCall
                                                  ? `${roomObj.numero} · Pendiente (clic para quitar)`
                                                  : `${roomObj.numero} · ${roomObj.edificio} · Piso ${roomObj.piso} · ${roomObj.vista} (clic para agregar)`
                                            : `Habitación ${cell}`
                                        }
                                        aria-pressed={Boolean(callItem)}
                                        className={`relative w-[56px] h-9 shrink-0 rounded-md border font-mono text-xs font-semibold tabular-nums flex items-center justify-center gap-0.5 transition-all ${
                                          isPendingCall
                                            ? 'bg-teal-700 text-white border-teal-800 hover:bg-teal-800 cursor-pointer'
                                            : isAnswered
                                              ? 'bg-emerald-50 text-emerald-900 border-emerald-500 hover:bg-emerald-100 cursor-pointer'
                                              : isUnanswered
                                                ? 'bg-rose-50 text-rose-900 border-rose-400 hover:bg-rose-100 cursor-pointer'
                                                : roomObj
                                                  ? 'bg-white text-slate-800 border-slate-300 hover:border-teal-700 hover:bg-teal-50/70 hover:text-teal-950 cursor-pointer'
                                                  : 'bg-slate-50 text-slate-400 border-slate-200 cursor-default'
                                        } ${
                                          isLocated
                                            ? 'ring-2 ring-slate-900 ring-offset-1 shadow-sm scale-[1.04] z-10'
                                            : ''
                                        }`}
                                      >
                                        {isPendingCall && (
                                          <Phone className="w-2.5 h-2.5 shrink-0 opacity-90" />
                                        )}
                                        {isAnswered && (
                                          <Check className="w-2.5 h-2.5 shrink-0 text-emerald-700" />
                                        )}
                                        {isUnanswered && (
                                          <PhoneOff className="w-2.5 h-2.5 shrink-0 text-rose-700" />
                                        )}
                                        <span>{cell}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        )
      ) : roomsByVista.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          No hay habitaciones cargadas en este piso.
        </div>
      ) : (
        <div className="space-y-5">
          {roomsByVista.map(({ vista, rooms: vistaRooms }) => (
            <section
              key={vista}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Vista / Orientación
                  </p>
                  <h3 className="text-base font-bold text-slate-900">{vista}</h3>
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {vistaRooms.length}{' '}
                  {vistaRooms.length === 1 ? 'habitación' : 'habitaciones'} ·{' '}
                  {vistaRooms[0]?.numero}–{vistaRooms[vistaRooms.length - 1]?.numero}
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9 xl:grid-cols-11 gap-2">
                {vistaRooms.map((room) => {
                  const callItem = callByRoomId.get(room.id) ?? null;
                  const isLocated = locatedRoomId === room.id;
                  const isPendingCall = callItem?.estado === 'pendiente';
                  const isAnswered = callItem?.estado === 'respondio';
                  const isUnanswered = callItem?.estado === 'no_respondio';
                  return (
                    <button
                      key={room.id}
                      ref={(node) => {
                        if (node) roomCellRefs.current.set(room.id, node);
                        else roomCellRefs.current.delete(room.id);
                      }}
                      type="button"
                      aria-pressed={Boolean(callItem)}
                      onClick={() => void handleRoomToggleForCall(room)}
                      className={`h-12 rounded-lg border font-mono text-sm font-bold tabular-nums flex items-center justify-center gap-1 transition-all cursor-pointer ${
                        isPendingCall
                          ? 'bg-teal-700 text-white border-teal-800 hover:bg-teal-800'
                          : isAnswered
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-500 hover:bg-emerald-100'
                            : isUnanswered
                              ? 'bg-rose-50 text-rose-900 border-rose-400 hover:bg-rose-100'
                              : 'bg-white text-slate-800 border-slate-300 hover:border-teal-700 hover:bg-teal-50/70 hover:text-teal-950'
                      } ${
                        isLocated
                          ? 'ring-2 ring-slate-900 ring-offset-1 shadow-sm'
                          : ''
                      }`}
                    >
                      {isPendingCall && <Phone className="w-3.5 h-3.5 shrink-0" />}
                      {isAnswered && <Check className="w-3.5 h-3.5 shrink-0 text-emerald-700" />}
                      {isUnanswered && <PhoneOff className="w-3.5 h-3.5 shrink-0 text-rose-700" />}
                      {!callItem && isLocated && <MapPin className="w-3.5 h-3.5 shrink-0" />}
                      {room.numero}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Optional Reference Resort Map Modal */}
      {showResortMap && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
          role="dialog"
          aria-modal="true"
          aria-labelledby="resort-map-title"
        >
          <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 id="resort-map-title" className="text-base font-bold text-slate-900">
                  Distribución general del complejo
                </h3>
                <p className="text-xs text-slate-500">
                  Referencia visual de ubicación de edificios y áreas comunes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowResortMap(false)}
                aria-label="Cerrar plano general"
                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 max-h-[78vh] overflow-auto">
              <img
                src={RESORT_MAP_IMAGE_PATH}
                alt="Mapa general del complejo hotelero"
                referrerPolicy="no-referrer"
                className="w-full h-auto rounded-xl border border-slate-200"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
