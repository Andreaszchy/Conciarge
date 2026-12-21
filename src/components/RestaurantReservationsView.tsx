import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BedDouble,
  CalendarDays,
  CheckCircle2,
  Clock,
  Crown,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  MapPin,
  Minus,
  Pencil,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Ticket,
  Trash2,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useHotelOps } from '../context/HotelOpsContext';
import type {
  GuestPlanType,
  RestaurantConfig,
  RestaurantReservation,
  RestaurantReservationStatus,
  SlotAvailability,
} from '../types/hotelOps';
import {
  addDaysIso,
  canPlanBookDate,
  computeSlotAvailability,
  formatRoomNumber,
  formatTime12h,
  generateRestaurantTimeSlots,
  getDayOfWeekFromIso,
  GUEST_PLAN_META,
  GUEST_PLAN_ORDER,
  isElitePlan,
  matchGuestNameAgainstCheckIn,
  RESERVATION_STATUS_META,
  toLocalIsoDate,
  WEEKDAY_SHORT_LABELS,
} from '../types/hotelOps';
import { RestaurantAdminConfigPanel } from './RestaurantAdminConfigPanel';

type RestaurantViewTab = 'disponibilidad' | 'agenda' | 'configuracion';
type GuestViewTab = 'reservar' | 'mis_reservaciones';

interface GuestLockedSession {
  roomNumero: string;
  roomId: string | null;
  hotelLocation: string | null;
  guestName: string;
  plan: GuestPlanType;
}

const GUEST_ROOM_STORAGE_KEY = 'cid_guest_restaurant_room_v1';

function readPersistedGuestSession(): GuestLockedSession | null {
  try {
    const raw = window.localStorage.getItem(GUEST_ROOM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GuestLockedSession>;
    if (!parsed || typeof parsed.roomNumero !== 'string' || !parsed.roomNumero.trim()) {
      return null;
    }
    const validPlan: GuestPlanType =
      parsed.plan && GUEST_PLAN_ORDER.includes(parsed.plan) ? parsed.plan : 'all_inclusive';
    return {
      roomNumero: parsed.roomNumero.trim(),
      roomId: typeof parsed.roomId === 'string' ? parsed.roomId : null,
      hotelLocation: typeof parsed.hotelLocation === 'string' ? parsed.hotelLocation : null,
      guestName: typeof parsed.guestName === 'string' ? parsed.guestName.trim() : '',
      plan: validPlan,
    };
  } catch {
    return null;
  }
}

interface RestaurantReservationsViewProps {
  guestMode?: boolean;
  isPreview?: boolean;
  onExitPreview?: () => void;
  onOpenGuestPreview?: () => void;
}

interface BookingModalTarget {
  restaurant: RestaurantConfig;
  fecha: string;
  slot: SlotAvailability;
}

function formatDateLongEs(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function formatDateCompactEs(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
}

const LA_PERGOLA_THEMES_BY_DOW: Record<number, string> = {
  1: 'Cena Buffet Tema Internacional',
  2: 'Cena Buffet Tema Parrillada',
  3: 'Cena Buffet Tema Regional',
  4: 'Cena Buffet Tema Pescador',
  5: 'Cena Buffet Italiano',
  6: 'Cena Buffet Mexicano',
  0: 'Cena Buffet Español',
};

const CALENDAR_DOW_ORDER: number[] = [1, 2, 3, 4, 5, 6, 0]; // Lun -> Dom

export function RestaurantReservationsView({
  guestMode = false,
  isPreview = false,
  onExitPreview,
  onOpenGuestPreview,
}: RestaurantReservationsViewProps) {
  const {
    restaurants,
    restaurantOverrides,
    restaurantReservations,
    restaurantRules,
    rooms,
    estancias,
    hotelById,
    huespedById,
    roomById,
    restaurantById,
    loading,
    error,
    reload,
    createRestaurantReservation,
    updateRestaurantReservation,
    updateRestaurantReservationStatus,
  } = useHotelOps();

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const [activeTab, setActiveTab] = useState<RestaurantViewTab>('disponibilidad');

  // Guest locked room session (required before booking in guestMode; immutable once confirmed)
  const [guestSession, setGuestSession] = useState<GuestLockedSession | null>(() =>
    guestMode && !isPreview ? readPersistedGuestSession() : null
  );
  const [guestTab, setGuestTab] = useState<GuestViewTab>('reservar');
  const [declareRoomInput, setDeclareRoomInput] = useState('');
  const [declareGuestName, setDeclareGuestName] = useState('');
  const [declareError, setDeclareError] = useState<string | null>(null);

  // Guest self-service edit & cancel state
  const [editingReservation, setEditingReservation] = useState<RestaurantReservation | null>(null);
  const [editPartySize, setEditPartySize] = useState<number>(2);
  const [editHora, setEditHora] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editSubmitting, setEditSubmitting] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [cancelConfirmId, setCancelConfirmId] = useState<string | null>(null);
  const [guestActionFeedback, setGuestActionFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Availability view controls
  const [selectedPlan, setSelectedPlan] = useState<GuestPlanType>(
    () => (guestMode && !isPreview ? readPersistedGuestSession()?.plan : null) ?? 'all_inclusive'
  );
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [restaurantFilter, setRestaurantFilter] = useState<string>('all');
  const [partyFilter, setPartyFilter] = useState<number>(2);
  const [showWeeklyCalendar, setShowWeeklyCalendar] = useState<boolean>(false);

  // Booking modal state
  const [bookingTarget, setBookingTarget] = useState<BookingModalTarget | null>(null);
  const [bookingPlan, setBookingPlan] = useState<GuestPlanType>('all_inclusive');
  const [bookingGuestName, setBookingGuestName] = useState('');
  const [bookingRoomNumber, setBookingRoomNumber] = useState('');
  const [bookingRoomId, setBookingRoomId] = useState<string | null>(null);
  const [bookingPartySize, setBookingPartySize] = useState(2);
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingForceAdmin, setBookingForceAdmin] = useState(false);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmedReservation, setConfirmedReservation] = useState<RestaurantReservation | null>(
    null
  );

  // Agenda tab filters
  const [agendaDate, setAgendaDate] = useState<string>(todayIso);
  const [agendaShowAllUpcoming, setAgendaShowAllUpcoming] = useState<boolean>(false);
  const [agendaRestFilter, setAgendaRestFilter] = useState<string>('all');
  const [agendaPlanFilter, setAgendaPlanFilter] = useState<'all' | 'standard' | 'elite'>('all');
  const [agendaStatusFilter, setAgendaStatusFilter] = useState<'all' | RestaurantReservationStatus>(
    'all'
  );
  const [agendaSearch, setAgendaSearch] = useState('');

  // In-house rooms lookup (strictly for Admin/Concierge autocomplete — never rendered in guestMode)
  const inHouseOptions = useMemo(() => {
    if (guestMode) return [];
    return estancias
      .filter((st) => st.estado === 'en_casa')
      .map((st) => {
        const room = roomById.get(st.roomId);
        const guest = huespedById.get(st.huespedId);
        if (!room || !guest) return null;
        return {
          stayId: st.id,
          roomId: room.id,
          roomNumero: room.numero,
          guestName: guest.nombre,
          edificio: room.edificio,
          plan: st.plan,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => a.roomNumero.localeCompare(b.roomNumero, 'es', { numeric: true }));
  }, [guestMode, estancias, roomById, huespedById]);

  // Live active stay lookup for the locked guest room so upgrades in Reception propagate immediately
  const liveGuestStay = useMemo(() => {
    if (!guestSession) return null;
    const normalized = guestSession.roomNumero.trim().toLowerCase();
    const matchedRoom = rooms.find(
      (r) =>
        (guestSession.roomId && r.id === guestSession.roomId) ||
        r.numero.trim().toLowerCase() === normalized
    );
    if (!matchedRoom) return null;
    return estancias.find((st) => st.roomId === matchedRoom.id && st.estado === 'en_casa') ?? null;
  }, [guestSession, rooms, estancias]);

  // Validate persisted guest session against active check-in & keep plan synced on upgrades
  useEffect(() => {
    if (!guestMode || !guestSession || loading) return;

    if (!liveGuestStay) {
      setGuestSession(null);
      if (!isPreview) {
        try {
          window.localStorage.removeItem(GUEST_ROOM_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
      }
      return;
    }

    const primaryGuestName = huespedById.get(liveGuestStay.huespedId)?.nombre ?? '';
    const registeredNames = [primaryGuestName, ...liveGuestStay.acompanantes].filter(
      (n) => n.trim().length > 0
    );
    if (!matchGuestNameAgainstCheckIn(guestSession.guestName, registeredNames)) {
      setGuestSession(null);
      if (!isPreview) {
        try {
          window.localStorage.removeItem(GUEST_ROOM_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
      }
      return;
    }

    if (liveGuestStay.plan === guestSession.plan) return;
    const synced: GuestLockedSession = { ...guestSession, plan: liveGuestStay.plan };
    setGuestSession(synced);
    setSelectedPlan(liveGuestStay.plan);
    if (!isPreview) {
      try {
        window.localStorage.setItem(GUEST_ROOM_STORAGE_KEY, JSON.stringify(synced));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [guestMode, guestSession, liveGuestStay, loading, huespedById, isPreview]);

  const weekDates = useMemo(() => {
    const count = Math.max(7, restaurantRules.maxDiasAnticipacionElite + 1);
    return Array.from({ length: Math.min(count, 7) }, (_, i) => addDaysIso(todayIso, i));
  }, [todayIso, restaurantRules.maxDiasAnticipacionElite]);

  const effectiveSelectedPlan: GuestPlanType =
    guestMode && guestSession
      ? liveGuestStay?.plan ?? guestSession.plan
      : selectedPlan;

  const guestReservations = useMemo(() => {
    if (!guestSession) return [];
    const normalizedRoom = guestSession.roomNumero.trim().toLowerCase();
    return restaurantReservations
      .filter((r) => r.habitacionNumero.trim().toLowerCase() === normalizedRoom)
      .sort((a, b) => {
        if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha);
        return a.hora.localeCompare(b.hora);
      });
  }, [guestSession, restaurantReservations]);

  const guestActiveUpcomingReservations = useMemo(
    () => guestReservations.filter((r) => r.estado !== 'cancelada' && r.fecha >= todayIso),
    [guestReservations, todayIso]
  );

  const guestPastOrCancelledReservations = useMemo(
    () => guestReservations.filter((r) => r.estado === 'cancelada' || r.fecha < todayIso),
    [guestReservations, todayIso]
  );

  const guestReservationForSelectedDate = useMemo(
    () =>
      guestActiveUpcomingReservations.find((r) => r.fecha === selectedDate) ?? null,
    [guestActiveUpcomingReservations, selectedDate]
  );

  const datePermission = useMemo(
    () => canPlanBookDate(effectiveSelectedPlan, selectedDate, todayIso, restaurantRules),
    [effectiveSelectedPlan, selectedDate, todayIso, restaurantRules]
  );

  const visibleRestaurants = useMemo(() => {
    const list = restaurants.filter((r) => (guestMode ? r.activo : true));
    if (restaurantFilter === 'all') return list;
    return list.filter((r) => r.id === restaurantFilter);
  }, [restaurants, restaurantFilter, guestMode]);

  const restaurantBoards = useMemo(() => {
    return visibleRestaurants.map((restaurant) => {
      const override =
        restaurantOverrides.find(
          (ov) => ov.restaurantId === restaurant.id && ov.fecha === selectedDate
        ) ?? null;
      const times = generateRestaurantTimeSlots(restaurant, override);
      const slots = times.map((hora) =>
        computeSlotAvailability({
          restaurant,
          fecha: selectedDate,
          hora,
          reservations: restaurantReservations,
          override,
          rules: restaurantRules,
          todayIso,
        })
      );

      const isDayOpen = slots.some((s) => s.isDayOpen);
      const totalDayCap = slots.reduce((acc, s) => acc + (s.isSlotOpen ? s.totalCap : 0), 0);
      const totalDayUsed = slots.reduce((acc, s) => acc + s.totalUsed, 0);
      const totalDayAvailableForPlan = slots.reduce((acc, s) => {
        if (!s.isSlotOpen) return acc;
        return (
          acc + (isElitePlan(effectiveSelectedPlan) ? s.availableForElite : s.availableForStandard)
        );
      }, 0);
      const releasedEliteSpotsToday = slots.reduce(
        (acc, s) => acc + s.releasedEliteForStandard,
        0
      );

      return {
        restaurant,
        override,
        slots,
        isDayOpen,
        totalDayCap,
        totalDayUsed,
        totalDayAvailableForPlan,
        releasedEliteSpotsToday,
      };
    });
  }, [
    visibleRestaurants,
    restaurantOverrides,
    selectedDate,
    restaurantReservations,
    restaurantRules,
    todayIso,
    effectiveSelectedPlan,
  ]);

  // Day operational summary KPIs
  const daySummary = useMemo(() => {
    const activeDayRes = restaurantReservations.filter(
      (r) => r.fecha === selectedDate && r.estado !== 'cancelada'
    );
    const totalGuests = activeDayRes.reduce((acc, r) => acc + r.personas, 0);
    const standardGuests = activeDayRes
      .filter((r) => !isElitePlan(r.plan))
      .reduce((acc, r) => acc + r.personas, 0);
    const eliteGuests = activeDayRes
      .filter((r) => isElitePlan(r.plan))
      .reduce((acc, r) => acc + r.personas, 0);
    const releasedEliteCount = restaurantBoards.reduce(
      (acc, b) => acc + b.releasedEliteSpotsToday,
      0
    );

    return {
      reservationsCount: activeDayRes.length,
      totalGuests,
      standardGuests,
      eliteGuests,
      releasedEliteCount,
    };
  }, [restaurantReservations, selectedDate, restaurantBoards]);

  // Agenda filtered reservations
  const filteredAgendaReservations = useMemo(() => {
    const q = agendaSearch.trim().toLowerCase();
    return restaurantReservations
      .filter((res) => {
        if (agendaShowAllUpcoming) {
          if (res.fecha < todayIso) return false;
        } else if (res.fecha !== agendaDate) {
          return false;
        }
        if (agendaRestFilter !== 'all' && res.restaurantId !== agendaRestFilter) return false;
        if (agendaPlanFilter === 'standard' && isElitePlan(res.plan)) return false;
        if (agendaPlanFilter === 'elite' && !isElitePlan(res.plan)) return false;
        if (agendaStatusFilter !== 'all' && res.estado !== agendaStatusFilter) return false;
        if (q) {
          const restName = restaurantById.get(res.restaurantId)?.nombre.toLowerCase() ?? '';
          const matches =
            res.huespedNombre.toLowerCase().includes(q) ||
            res.habitacionNumero.toLowerCase().includes(q) ||
            res.codigo.toLowerCase().includes(q) ||
            restName.includes(q);
          if (!matches) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha);
        if (a.hora !== b.hora) return a.hora.localeCompare(b.hora);
        return a.huespedNombre.localeCompare(b.huespedNombre, 'es');
      });
  }, [
    restaurantReservations,
    agendaShowAllUpcoming,
    todayIso,
    agendaDate,
    agendaRestFilter,
    agendaPlanFilter,
    agendaStatusFilter,
    agendaSearch,
    restaurantById,
  ]);

  const agendaKpis = useMemo(() => {
    const active = filteredAgendaReservations.filter((r) => r.estado !== 'cancelada');
    return {
      totalRes: active.length,
      totalCovers: active.reduce((acc, r) => acc + r.personas, 0),
      standardCovers: active
        .filter((r) => !isElitePlan(r.plan))
        .reduce((acc, r) => acc + r.personas, 0),
      eliteCovers: active
        .filter((r) => isElitePlan(r.plan))
        .reduce((acc, r) => acc + r.personas, 0),
    };
  }, [filteredAgendaReservations]);

  const handleDeclareRoomInput = (value: string) => {
    setDeclareRoomInput(value);
    setDeclareError(null);
  };

  const handleConfirmGuestDeclaration = (e: React.FormEvent) => {
    e.preventDefault();
    const roomNum = declareRoomInput.trim();
    const guestName = declareGuestName.trim();
    if (!roomNum || roomNum.length < 2) {
      setDeclareError('Ingresa tu número de habitación.');
      return;
    }
    if (!guestName || guestName.length < 3) {
      setDeclareError('Ingresa tu nombre como aparece en tu registro de check-in.');
      return;
    }

    const normalizedRoomInput = formatRoomNumber(roomNum).toLowerCase();
    const matchedRoom =
      rooms.find((r) => formatRoomNumber(r.numero).toLowerCase() === normalizedRoomInput) ?? null;
    const activeStay = matchedRoom
      ? estancias.find((st) => st.roomId === matchedRoom.id && st.estado === 'en_casa') ?? null
      : null;

    if (!matchedRoom || !activeStay) {
      setDeclareError(
        'Los datos ingresados no coinciden con un check-in activo. Verifica tu número de habitación y nombre (titular o acompañante) o acude a Recepción.'
      );
      return;
    }

    const primaryGuestName = huespedById.get(activeStay.huespedId)?.nombre ?? '';
    const registeredNames = [primaryGuestName, ...activeStay.acompanantes].filter(
      (n) => n.trim().length > 0
    );
    const matchedCanonicalName = matchGuestNameAgainstCheckIn(guestName, registeredNames);

    if (!matchedCanonicalName) {
      setDeclareError(
        'Los datos ingresados no coinciden con un check-in activo. Verifica tu número de habitación y nombre (titular o acompañante) o acude a Recepción.'
      );
      return;
    }

    const assignedPlan: GuestPlanType = activeStay.plan;
    const hotelName = hotelById.get(matchedRoom.hotelId)?.nombre ?? null;
    const hotelLocation = hotelName ? `${hotelName} · ${matchedRoom.edificio}` : null;

    const nextSession: GuestLockedSession = {
      roomNumero: matchedRoom.numero,
      roomId: matchedRoom.id,
      hotelLocation,
      guestName: matchedCanonicalName,
      plan: assignedPlan,
    };

    setGuestSession(nextSession);
    setSelectedPlan(assignedPlan);
    setSelectedDate(todayIso);
    if (!isPreview) {
      try {
        window.localStorage.setItem(GUEST_ROOM_STORAGE_KEY, JSON.stringify(nextSession));
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  const handleOpenBookingModal = (restaurant: RestaurantConfig, slot: SlotAvailability) => {
    const activePlan = guestMode && guestSession ? effectiveSelectedPlan : selectedPlan;
    const elite = isElitePlan(activePlan);
    const maxSeats = elite ? slot.availableForElite : slot.availableForStandard;
    const maxParty = Math.min(maxSeats, restaurantRules.maxPersonasPorReservacion);
    setBookingTarget({ restaurant, fecha: selectedDate, slot });
    setBookingPlan(activePlan);
    setBookingPartySize(Math.min(Math.max(1, partyFilter), Math.max(1, maxParty)));
    setBookingGuestName(guestMode && guestSession ? guestSession.guestName : '');
    setBookingRoomNumber(guestMode && guestSession ? guestSession.roomNumero : '');
    setBookingRoomId(guestMode && guestSession ? guestSession.roomId : null);
    setBookingNotes('');
    setBookingForceAdmin(false);
    setBookingError(null);
    setConfirmedReservation(null);
  };

  const modalLiveSlot = useMemo(() => {
    if (!bookingTarget) return null;
    const override =
      restaurantOverrides.find(
        (ov) => ov.restaurantId === bookingTarget.restaurant.id && ov.fecha === bookingTarget.fecha
      ) ?? null;
    return computeSlotAvailability({
      restaurant: bookingTarget.restaurant,
      fecha: bookingTarget.fecha,
      hora: bookingTarget.slot.hora,
      reservations: restaurantReservations,
      override,
      rules: restaurantRules,
      todayIso,
    });
  }, [bookingTarget, restaurantOverrides, restaurantReservations, restaurantRules, todayIso]);

  const modalMaxSeats = useMemo(() => {
    if (!modalLiveSlot) return 1;
    if (bookingForceAdmin) return Math.max(0, modalLiveSlot.totalRemaining);
    return isElitePlan(bookingPlan)
      ? modalLiveSlot.availableForElite
      : modalLiveSlot.availableForStandard;
  }, [modalLiveSlot, bookingPlan, bookingForceAdmin]);

  const modalMaxBookableParty = useMemo(() => {
    if (bookingForceAdmin) return modalMaxSeats;
    return Math.min(modalMaxSeats, restaurantRules.maxPersonasPorReservacion);
  }, [modalMaxSeats, bookingForceAdmin, restaurantRules.maxPersonasPorReservacion]);

  const handleRoomInputChange = (value: string) => {
    setBookingRoomNumber(value);
    const trimmed = formatRoomNumber(value).toLowerCase();
    const matchedInHouse = inHouseOptions.find(
      (opt) => formatRoomNumber(opt.roomNumero).toLowerCase() === trimmed
    );
    if (matchedInHouse) {
      setBookingRoomId(matchedInHouse.roomId);
      setBookingPlan(matchedInHouse.plan);
      if (!bookingGuestName.trim()) {
        setBookingGuestName(matchedInHouse.guestName);
      }
      return;
    }
    const matchedRoom = rooms.find((r) => formatRoomNumber(r.numero).toLowerCase() === trimmed);
    setBookingRoomId(matchedRoom?.id ?? null);
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingTarget) return;
    if (guestMode && !guestSession) {
      setBookingError('Debes declarar tu habitación antes de reservar.');
      return;
    }
    setBookingError(null);
    setBookingSubmitting(true);
    try {
      const effectiveRoomNumber =
        guestMode && guestSession ? guestSession.roomNumero : bookingRoomNumber;
      const effectiveRoomId = guestMode && guestSession ? guestSession.roomId : bookingRoomId;
      const effectivePlan = guestMode && guestSession ? effectiveSelectedPlan : bookingPlan;

      const created = await createRestaurantReservation({
        restaurantId: bookingTarget.restaurant.id,
        fecha: bookingTarget.fecha,
        hora: bookingTarget.slot.hora,
        huespedNombre: bookingGuestName,
        habitacionNumero: effectiveRoomNumber,
        roomId: effectiveRoomId,
        plan: effectivePlan,
        personas: bookingPartySize,
        notas: bookingNotes,
        forzarAdministrador: !guestMode && bookingForceAdmin,
      });
      setConfirmedReservation(created);
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : 'No se pudo completar la reservación.'
      );
    } finally {
      setBookingSubmitting(false);
    }
  };

  // --- Guest & Admin Reservation Edit / Cancel ---
  const handleOpenEditReservation = (res: RestaurantReservation) => {
    setEditingReservation(res);
    setEditPartySize(res.personas);
    setEditHora(res.hora);
    setEditNotes(res.notas);
    setEditError(null);
    setCancelConfirmId(null);
  };

  const editModalContext = useMemo(() => {
    if (!editingReservation) return null;
    const restaurant = restaurantById.get(editingReservation.restaurantId);
    if (!restaurant) return null;

    const normalizedRoom = editingReservation.habitacionNumero.trim().toLowerCase();
    const matchedRoom = rooms.find(
      (r) =>
        (editingReservation.roomId && r.id === editingReservation.roomId) ||
        r.numero.trim().toLowerCase() === normalizedRoom
    );
    const activeStay = matchedRoom
      ? estancias.find((st) => st.roomId === matchedRoom.id && st.estado === 'en_casa')
      : null;
    const livePlan: GuestPlanType =
      guestMode && guestSession
        ? effectiveSelectedPlan
        : activeStay?.plan ?? editingReservation.plan;

    const override =
      restaurantOverrides.find(
        (ov) => ov.restaurantId === restaurant.id && ov.fecha === editingReservation.fecha
      ) ?? null;
    const otherReservations = restaurantReservations.filter(
      (r) => r.id !== editingReservation.id
    );
    const times = generateRestaurantTimeSlots(restaurant, override);
    const slots = times.map((hora) =>
      computeSlotAvailability({
        restaurant,
        fecha: editingReservation.fecha,
        hora,
        reservations: otherReservations,
        override,
        rules: restaurantRules,
        todayIso,
      })
    );

    const selectedSlot = slots.find((s) => s.hora === editHora) ?? null;
    const elite = isElitePlan(livePlan);
    const selectedSlotSeats = selectedSlot
      ? !guestMode
        ? selectedSlot.totalRemaining
        : elite
          ? selectedSlot.availableForElite
          : selectedSlot.availableForStandard
      : 0;

    return {
      restaurant,
      livePlan,
      elite,
      slots,
      selectedSlot,
      selectedSlotSeats,
    };
  }, [
    editingReservation,
    restaurantById,
    rooms,
    estancias,
    guestMode,
    guestSession,
    effectiveSelectedPlan,
    restaurantOverrides,
    restaurantReservations,
    restaurantRules,
    todayIso,
    editHora,
  ]);

  const handleSubmitEditReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReservation) return;
    setEditError(null);
    setEditSubmitting(true);
    try {
      const updated = await updateRestaurantReservation(editingReservation.id, {
        personas: editPartySize,
        hora: editHora,
        notas: editNotes,
        forzarAdministrador: !guestMode,
      });
      const restName = restaurantById.get(updated.restaurantId)?.nombre ?? updated.restaurantId;
      setEditingReservation(null);
      setGuestActionFeedback({
        type: 'ok',
        text: `Reservación ${updated.codigo} actualizada: ${restName} a las ${formatTime12h(updated.hora)} para ${updated.personas} ${updated.personas === 1 ? 'comensal' : 'comensales'}.`,
      });
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'No se pudo actualizar la reservación.'
      );
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleConfirmCancelReservation = async (res: RestaurantReservation) => {
    setGuestActionFeedback(null);
    try {
      await updateRestaurantReservationStatus(res.id, 'cancelada');
      setCancelConfirmId(null);
      setGuestActionFeedback({
        type: 'ok',
        text: `Reservación ${res.codigo} cancelada. Se liberaron ${res.personas} ${res.personas === 1 ? 'espacio' : 'espacios'} y ya puedes reservar nuevamente este día.`,
      });
    } catch (err) {
      setGuestActionFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo cancelar la reservación.',
      });
    }
  };

  const handleExportAgendaCsv = () => {
    const header = [
      'Codigo',
      'Fecha',
      'Hora',
      'Restaurante',
      'Huesped',
      'Habitacion',
      'Plan',
      'Personas',
      'Estado',
      'CupoEliteLiberado',
      'Notas',
    ];
    const escape = (val: string | number | boolean) => `"${String(val).replace(/"/g, '""')}"`;
    const rows = filteredAgendaReservations.map((r) => [
      r.codigo,
      r.fecha,
      formatTime12h(r.hora),
      restaurantById.get(r.restaurantId)?.nombre ?? r.restaurantId,
      r.huespedNombre,
      r.habitacionNumero,
      GUEST_PLAN_META[r.plan].label,
      r.personas,
      RESERVATION_STATUS_META[r.estado].label,
      r.usoCupoEliteLiberado ? 'Si' : 'No',
      r.notas,
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(escape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reservaciones_restaurantes_${agendaShowAllUpcoming ? 'semana' : agendaDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-24 bg-white border border-slate-200 rounded-2xl" />
        <div className="h-28 bg-white border border-slate-200 rounded-2xl" />
        <div className="h-64 bg-white border border-slate-200 rounded-2xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
        <h3 className="text-base font-bold text-slate-900">
          No se pudieron cargar las reservaciones
        </h3>
        <p className="text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => void reload()}
          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          Reintentar
        </button>
      </div>
    );
  }

  const isSelectedPlanElite = isElitePlan(effectiveSelectedPlan);
  const isTodaySelected = selectedDate === todayIso;
  const requiresGuestDeclaration = guestMode && !guestSession;

  const content = (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          {guestMode && (
            <p className="text-xs font-semibold text-teal-800">
              CID · Reservaciones Gastronómicas
            </p>
          )}
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            {guestMode ? 'Reserva tu cena en nuestros restaurantes' : 'Reservaciones de Restaurantes'}
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            {guestMode
              ? requiresGuestDeclaration
                ? 'Antes de iniciar, declara el número de habitación en el que te hospedas para consultar horarios y tus reservaciones.'
                : 'Consulta turnos disponibles cada 30 minutos (5:30 PM – 9:30 PM) y revisa en todo momento tus reservaciones confirmadas.'
              : 'Turnos cada 30 minutos (5:30 PM – 9:30 PM) con los 20/15 espacios completos disponibles para All Inclusive/E.P. (hoy y mañana) y para Elite toda la semana.'}
          </p>
        </div>

        {!guestMode && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenGuestPreview && (
              <button
                type="button"
                onClick={onOpenGuestPreview}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Vista huésped
              </button>
            )}
          </div>
        )}
      </div>

      {/* GUEST GATE: Mandatory Room Declaration (Immutable once confirmed) */}
      {requiresGuestDeclaration && (
        <section
          aria-label="Declaración de habitación"
          className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Declara tu habitación para comenzar
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Ingresa la habitación en la que te encuentras hospedado para ver tu disponibilidad,
              hacer una reservación o consultar si ya tienes una cena confirmada.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-950">
            <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong className="font-semibold">Importante:</strong> una vez confirmada tu
              habitación no podrás modificarla. Asegúrate de escribir el número correcto de tu
              llave.
            </span>
          </div>

          {declareError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-900">
              {declareError}
            </div>
          )}

          <form onSubmit={handleConfirmGuestDeclaration} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Número de habitación
                </label>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={declareRoomInput}
                  onChange={(e) => handleDeclareRoomInput(e.target.value)}
                  placeholder="Ej. 5104"
                  className="w-full h-11 px-3.5 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Nombre del huésped o acompañante
                </label>
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={declareGuestName}
                  onChange={(e) => {
                    setDeclareGuestName(e.target.value);
                    setDeclareError(null);
                  }}
                  placeholder="Titular o acompañante registrado"
                  className="w-full h-11 px-3.5 text-sm bg-white border border-slate-300 rounded-xl focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <p className="text-xs font-semibold text-slate-700">
                Acceso confidencial verificado con tu Check-in
              </p>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Validamos que tu habitación y nombre coincidan con el registro de check-in (titular
                o acompañante; no importa si omites acentos). Al ingresar, tu plan de estancia y
                beneficios se cargarán automáticamente.
              </p>
            </div>

            <button
              type="submit"
              className="w-full min-h-[46px] px-5 py-3 text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Verificar habitación y continuar
            </button>
          </form>
        </section>
      )}

      {/* GUEST LOCKED IDENTITY BAR + NAVIGATION TABS */}
      {guestMode && guestSession && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <BedDouble className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    Habitación {guestSession.roomNumero}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-sm font-semibold text-slate-800 truncate">
                    {guestSession.guestName}
                  </span>
                </div>
                <p className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${GUEST_PLAN_META[effectiveSelectedPlan].accentTextClass}`}
                  >
                    {isElitePlan(effectiveSelectedPlan) && (
                      <Crown className="w-3.5 h-3.5 shrink-0" />
                    )}
                    {GUEST_PLAN_META[effectiveSelectedPlan].label}
                  </span>
                  <span>· Plan asignado en Recepción</span>
                  {guestSession.hotelLocation ? ` · ${guestSession.hotelLocation}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 shrink-0">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Habitación fijada · No modificable</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
            <button
              type="button"
              onClick={() => setGuestTab('reservar')}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                guestTab === 'reservar'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4 shrink-0" />
              Reservar restaurante
            </button>
            <button
              type="button"
              onClick={() => setGuestTab('mis_reservaciones')}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                guestTab === 'mis_reservaciones'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Ticket className="w-4 h-4 shrink-0" />
              Mis reservaciones ({guestActiveUpcomingReservations.length})
            </button>
          </div>
        </div>
      )}

      {/* GUEST / ADMIN FEEDBACK BANNER FOR EDITS OR CANCELLATIONS */}
      {guestActionFeedback && (
        <div
          className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-3 text-xs ${
            guestActionFeedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            {guestActionFeedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            {guestActionFeedback.text}
          </span>
          <button
            type="button"
            onClick={() => setGuestActionFeedback(null)}
            aria-label="Cerrar notificación"
            className="p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* GUEST TAB: MIS RESERVACIONES */}
      {guestMode && guestSession && guestTab === 'mis_reservaciones' && (
        <section aria-label="Mis reservaciones confirmadas" className="space-y-5">
          {guestActiveUpcomingReservations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
              <Ticket className="w-9 h-9 text-slate-400 mx-auto" />
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-bold text-slate-900">
                  Aún no tienes reservaciones activas
                </h3>
                <p className="text-sm text-slate-600">
                  Cuando confirmes un turno para la habitación{' '}
                  <span className="font-mono font-semibold">{guestSession.roomNumero}</span>, tu
                  pase de reservación aparecerá aquí.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuestTab('reservar')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <UtensilsCrossed className="w-4 h-4" />
                Explorar restaurantes disponibles
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  Reservaciones activas · Hab. {guestSession.roomNumero}
                </h3>
                <span className="text-xs text-slate-500">
                  Puedes modificar comensales (máx. {restaurantRules.maxPersonasPorReservacion} pax), cambiar horario o cancelar
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {guestActiveUpcomingReservations.map((res) => {
                  const rest = restaurantById.get(res.restaurantId);
                  const statusMeta = RESERVATION_STATUS_META[res.estado];
                  const planMeta = GUEST_PLAN_META[res.plan];
                  const isConfirmingCancel = cancelConfirmId === res.id;

                  return (
                    <article
                      key={res.id}
                      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                          <div>
                            <p className="font-mono text-xs font-bold text-teal-800 tabular-nums">
                              {res.codigo}
                            </p>
                            <h4 className="text-lg font-bold text-slate-900 mt-0.5">
                              {rest?.nombre ?? res.restaurantId}
                            </h4>
                            {rest && (
                              <p className="text-xs text-slate-500">
                                {rest.cocina.split('·')[0].trim()} · {rest.ubicacion}
                              </p>
                            )}
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${statusMeta.textClass}`}
                          >
                            <span className={`w-2 h-2 rounded-full ${statusMeta.swatchClass}`} />
                            {statusMeta.label}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="space-y-0.5">
                            <span className="text-slate-500 block">Fecha</span>
                            <span className="font-semibold text-slate-900 capitalize">
                              {formatDateLongEs(res.fecha)}
                            </span>
                          </div>
                          <div className="space-y-0.5">
                            <span className="text-slate-500 block">Hora</span>
                            <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                              {formatTime12h(res.hora)}
                            </span>
                          </div>
                          <div className="space-y-0.5">
                            <span className="text-slate-500 block">Mesa / Comensales</span>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {res.personas} pax · Hab. {res.habitacionNumero}
                            </span>
                          </div>
                          <div className="space-y-0.5">
                            <span className="text-slate-500 block">Titular y Plan</span>
                            <span className="font-semibold text-slate-900 block truncate">
                              {res.huespedNombre} · {planMeta.label}
                            </span>
                          </div>
                        </div>

                        {rest && (
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 pt-1">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Ubicación: {rest.ubicacion} · Vestimenta: {rest.codigoVestimenta}
                            </span>
                          </div>
                        )}

                        {res.notas && (
                          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                            Notas: {res.notas}
                          </p>
                        )}
                      </div>

                      {res.estado === 'confirmada' ? (
                        isConfirmingCancel ? (
                          <div className="pt-3 border-t border-rose-200 bg-rose-50/70 -mx-5 -mb-5 sm:-mx-6 sm:-mb-6 px-5 py-3.5 sm:px-6 rounded-b-2xl space-y-2.5">
                            <p className="text-xs font-medium text-rose-950">
                              ¿Deseas cancelar tu reservación en{' '}
                              <strong>{rest?.nombre ?? res.restaurantId}</strong>? Se liberarán{' '}
                              {res.personas} {res.personas === 1 ? 'lugar' : 'lugares'} y podrás
                              volver a reservar este día.
                            </p>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setCancelConfirmId(null)}
                                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                              >
                                Mantener
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleConfirmCancelReservation(res)}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 rounded-lg hover:bg-rose-800 cursor-pointer"
                              >
                                Sí, cancelar reservación
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenEditReservation(res)}
                              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5 shrink-0" />
                              Modificar horario o comensales
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelConfirmId(res.id)}
                              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              Cancelar
                            </button>
                          </div>
                        )
                      ) : (
                        <p className="pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                          Tu mesa ya está en servicio. Para cualquier ajuste solicita apoyo al
                          capitán del restaurante.
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {guestPastOrCancelledReservations.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Historial anterior
              </h4>
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {guestPastOrCancelledReservations.map((res) => {
                  const restName = restaurantById.get(res.restaurantId)?.nombre ?? res.restaurantId;
                  const statusMeta = RESERVATION_STATUS_META[res.estado];
                  return (
                    <div
                      key={res.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
                    >
                      <div>
                        <span className="font-semibold text-slate-800">{restName}</span>
                        {' · '}
                        <span className="font-mono tabular-nums">
                          {formatDateCompactEs(res.fecha)} {formatTime12h(res.hora)}
                        </span>
                        {' · '}
                        <span className="font-mono">{res.personas} pax</span>
                      </div>
                      <span className={`font-semibold ${statusMeta.textClass}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Mode Tabs (Admin/Concierge view only) */}
      {!guestMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('disponibilidad')}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'disponibilidad'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UtensilsCrossed className="w-4 h-4 shrink-0" />
              Disponibilidad y Reservar
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('agenda')}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'agenda'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              Agenda ({restaurantReservations.filter((r) => r.fecha === todayIso && r.estado !== 'cancelada').length} hoy)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('configuracion')}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'configuracion'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Settings2 className="w-4 h-4 shrink-0" />
              Configuración
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: Availability & Booking */}
      {((guestMode && guestSession && guestTab === 'reservar') ||
        (!guestMode && activeTab === 'disponibilidad')) && (
        <div className="space-y-6">
          {/* Active reservation banner for the selected date in guest mode */}
          {guestMode && guestSession && guestReservationForSelectedDate && (
            <div className="bg-teal-50 border border-teal-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5 text-xs text-teal-950">
                  <p className="font-bold text-sm">
                    Ya tienes una reservación para este día en{' '}
                    {restaurantById.get(guestReservationForSelectedDate.restaurantId)?.nombre ??
                      guestReservationForSelectedDate.restaurantId}
                  </p>
                  <p className="text-teal-900">
                    <span className="font-mono font-semibold">
                      {formatTime12h(guestReservationForSelectedDate.hora)}
                    </span>
                    {' · '}
                    {guestReservationForSelectedDate.personas} pax · Código{' '}
                    <span className="font-mono font-semibold">
                      {guestReservationForSelectedDate.codigo}
                    </span>{' '}
                    (máx. {restaurantRules.maxReservacionesPorDiaPorHabitacion} reservación por día).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {guestReservationForSelectedDate.estado === 'confirmada' && (
                  <button
                    type="button"
                    onClick={() => handleOpenEditReservation(guestReservationForSelectedDate)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-950 bg-white border border-teal-300 rounded-lg hover:bg-teal-100/60 whitespace-nowrap cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Modificar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGuestTab('mis_reservaciones')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-800 rounded-lg hover:bg-teal-900 whitespace-nowrap cursor-pointer"
                >
                  Ver mi reservación
                </button>
              </div>
            </div>
          )}

          {/* Plan selector + Week strip unified control surface */}
          <section
            aria-label="Selector de plan y fecha"
            className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5"
          >
            {/* Row 1: Guest Plan (editable in Admin, live from Check-in/Upgrades in Guest Mode) + Party Size + Restaurant filter */}
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
              {guestMode && guestSession ? (
                <div className="space-y-1">
                  <span className="block text-xs font-semibold text-slate-500">
                    Plan de estancia vigente (asignado en Check-in)
                  </span>
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                    {isElitePlan(effectiveSelectedPlan) && (
                      <Crown className="w-4 h-4 text-amber-700 shrink-0" />
                    )}
                    <span>{GUEST_PLAN_META[effectiveSelectedPlan].label}</span>
                    <span className="text-xs font-normal text-slate-500">
                      · Hab. {guestSession.roomNumero}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Tipo de huésped / plan de estancia
                  </label>
                  <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                    {GUEST_PLAN_ORDER.map((plan) => {
                      const active = selectedPlan === plan;
                      const elite = isElitePlan(plan);
                      return (
                        <button
                          key={plan}
                          type="button"
                          onClick={() => setSelectedPlan(plan)}
                          className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? elite
                                ? 'bg-amber-700 text-white shadow-sm'
                                : 'bg-slate-900 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {elite && <Crown className="w-3.5 h-3.5 shrink-0" />}
                          <span>{GUEST_PLAN_META[plan].label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Comensales (máx. {restaurantRules.maxPersonasPorReservacion} pax)
                  </label>
                  <div className="inline-flex items-center h-10 bg-white border border-slate-200 rounded-lg px-1.5 gap-1">
                    <button
                      type="button"
                      onClick={() => setPartyFilter((p) => Math.max(1, p - 1))}
                      aria-label="Menos comensales"
                      className="w-7 h-7 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-8 text-center font-mono text-sm font-bold tabular-nums text-slate-900">
                      {Math.min(partyFilter, restaurantRules.maxPersonasPorReservacion)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPartyFilter((p) =>
                          Math.min(restaurantRules.maxPersonasPorReservacion, p + 1)
                        )
                      }
                      disabled={partyFilter >= restaurantRules.maxPersonasPorReservacion}
                      aria-label="Más comensales"
                      className="w-7 h-7 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1 min-w-[190px]">
                  <label className="block text-xs font-semibold text-slate-700">Restaurante</label>
                  <select
                    value={restaurantFilter}
                    onChange={(e) => setRestaurantFilter(e.target.value)}
                    aria-label="Filtrar por restaurante"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-teal-700 focus:outline-none"
                  >
                    <option value="all">Todos los restaurantes ({visibleRestaurants.length})</option>
                    {restaurants
                      .filter((r) => (guestMode ? r.activo : true))
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nombre} ({r.capacidadPorTurno} / turno)
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Policy line — clean unboxed typography */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-slate-900">
                  {GUEST_PLAN_META[effectiveSelectedPlan].label}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isSelectedPlanElite
                    ? `Todos los espacios (20/15 por turno) disponibles toda la semana (${restaurantRules.maxDiasAnticipacionElite + 1} días) · Máx. ${restaurantRules.maxReservacionesPorDiaPorHabitacion} res./día · Máx. ${restaurantRules.maxPersonasPorReservacion} pax/mesa`
                    : `Todos los espacios (20/15 por turno) disponibles hoy y mañana · Máx. ${restaurantRules.maxReservacionesPorDiaPorHabitacion} res./día · Máx. ${restaurantRules.maxPersonasPorReservacion} pax/mesa`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowWeeklyCalendar((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 hover:underline cursor-pointer"
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  {showWeeklyCalendar ? 'Ocultar calendario semanal' : 'Ver calendario semanal'}
                </button>
                {!guestMode && (
                  <div className="font-mono tabular-nums text-slate-500">
                    {daySummary.reservationsCount} reservas · {daySummary.totalGuests} comensales (
                    {daySummary.standardGuests} AI/EP · {daySummary.eliteGuests} Elite)
                  </div>
                )}
              </div>
            </div>

            {/* Collapsible Weekly Specialty & Buffet Schedule Matrix */}
            {showWeeklyCalendar && (
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">
                    Calendario semanal de operación (Lun – Dom)
                  </p>
                  <span className="text-[11px] text-slate-500">
                    Refleja los días activos configurados por los administradores
                  </span>
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-3">Restaurante</th>
                        <th className="py-2.5 px-3">Servicio</th>
                        {CALENDAR_DOW_ORDER.map((dow) => (
                          <th key={dow} className="py-2.5 px-2.5 text-center">
                            {WEEKDAY_SHORT_LABELS[dow]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {restaurants.map((rest) => (
                        <tr key={rest.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                            <div>{rest.nombre}</div>
                            <div className="text-[11px] font-normal text-slate-500">
                              {rest.cocina.split('·')[0].trim()}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            Con reserva · {rest.capacidadPorTurno} pax/turno
                          </td>
                          {CALENDAR_DOW_ORDER.map((dow) => {
                            const open = rest.activo && rest.diasOperacion.includes(dow);
                            return (
                              <td key={dow} className="py-2.5 px-2 text-center whitespace-nowrap">
                                <span
                                  className={`text-[11px] font-semibold ${
                                    open ? 'text-teal-800' : 'text-amber-700/75'
                                  }`}
                                >
                                  {open ? 'Abierto' : 'Cerrado'}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      <tr className="bg-slate-50/50">
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          <div>La Pérgola</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            Cena Noches Tema
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                          Sin reserva · 6:00–10:30 PM
                        </td>
                        {CALENDAR_DOW_ORDER.map((dow) => (
                          <td key={dow} className="py-2.5 px-2 text-center text-[11px] text-slate-700">
                            {LA_PERGOLA_THEMES_BY_DOW[dow]
                              .replace('Cena Buffet Tema ', '')
                              .replace('Cena Buffet ', '')}
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-slate-50/50">
                        <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          <div>La Concha</div>
                          <div className="text-[11px] font-normal text-slate-500">
                            Buffet Int. y a la Carta
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                          Sin reserva · 6:00–10:30 PM
                        </td>
                        {CALENDAR_DOW_ORDER.map((dow) => (
                          <td
                            key={dow}
                            className="py-2.5 px-2 text-center text-[11px] font-semibold text-teal-800 whitespace-nowrap"
                          >
                            Todos los días
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Row 2: 7-day Week Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {weekDates.map((iso, idx) => {
                const isSelected = iso === selectedDate;
                const perm = canPlanBookDate(
                  effectiveSelectedPlan,
                  iso,
                  todayIso,
                  restaurantRules
                );
                const dow = getDayOfWeekFromIso(iso);
                const dayCount = restaurantReservations.filter(
                  (r) => r.fecha === iso && r.estado !== 'cancelada'
                ).length;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setSelectedDate(iso)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer min-h-[72px] flex flex-col justify-between ${
                      isSelected
                        ? isSelectedPlanElite
                          ? 'bg-amber-800 text-white border-amber-800'
                          : 'bg-slate-900 text-white border-slate-900'
                        : perm.allowed
                          ? 'bg-white text-slate-900 border-slate-200 hover:border-teal-700'
                          : 'bg-slate-50 text-slate-400 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
                        {idx === 0 ? 'Hoy' : idx === 1 ? 'Mañana' : WEEKDAY_SHORT_LABELS[dow]}
                      </span>
                      {!perm.allowed && <Lock className="w-3 h-3 shrink-0 opacity-70" />}
                    </div>

                    <div className="text-sm font-bold tabular-nums mt-1">
                      {formatDateCompactEs(iso)}
                    </div>

                    <div
                      className={`text-[11px] mt-1 font-medium tabular-nums ${
                        isSelected
                          ? 'opacity-90'
                          : perm.allowed
                            ? 'text-slate-500'
                            : 'text-amber-800/80'
                      }`}
                    >
                      {!perm.allowed
                        ? 'Solo Elite'
                        : !guestMode
                          ? `${dayCount} res.`
                          : 'Disponible'}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Date restricted notice for Non-Elite on days +2..+6 */}
          {!datePermission.allowed && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900">
                    Fecha reservada exclusivamente para planes Elite y Elite Millonarios
                  </h3>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {datePermission.reason} Para consultar o reservar el{' '}
                    <span className="font-semibold capitalize">{formatDateLongEs(selectedDate)}</span>
                    , cambia a un plan Elite o elige Hoy / Mañana.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayIso)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  Ir a Hoy
                </button>
                {!guestMode && (
                  <button
                    type="button"
                    onClick={() => setSelectedPlan('elite')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 whitespace-nowrap cursor-pointer"
                  >
                    <Crown className="w-3.5 h-3.5" />
                    Ver como Elite
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Restaurant Availability Boards */}
          <div className="space-y-5">
            {restaurantBoards.map(
              ({
                restaurant,
                slots,
                isDayOpen,
                totalDayCap,
                totalDayUsed,
                totalDayAvailableForPlan,
              }) => {
                const occPct =
                  totalDayCap > 0 ? Math.min(100, Math.round((totalDayUsed / totalDayCap) * 100)) : 0;

                return (
                  <article
                    key={restaurant.id}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
                  >
                    {/* Restaurant Card Header */}
                    <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <h3 className="text-lg font-bold tracking-tight text-slate-900">
                            {restaurant.nombre}
                          </h3>
                          <span className="text-xs font-medium text-slate-500">
                            {restaurant.ubicacion}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          {restaurant.cocina} · Vestimenta: {restaurant.codigoVestimenta} ·{' '}
                          <span className="font-mono tabular-nums">
                            {restaurant.capacidadPorTurno} lugares/turno
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-5 shrink-0">
                        <div className="text-left lg:text-right">
                          <div className="text-xs text-slate-500">
                            {isDayOpen ? 'Disponibles para tu plan' : 'Estado del día'}
                          </div>
                          <div className="font-mono text-base font-bold tabular-nums text-slate-900">
                            {!isDayOpen ? (
                              <span className="text-rose-700">Cerrado</span>
                            ) : !datePermission.allowed ? (
                              <span className="text-slate-400">Solo Elite</span>
                            ) : (
                              <span>{totalDayAvailableForPlan} lugares</span>
                            )}
                          </div>
                        </div>

                        {!guestMode && isDayOpen && (
                          <div className="w-28 space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                              <span>Ocupación</span>
                              <span>{occPct}%</span>
                            </div>
                            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-teal-700 rounded-full"
                                style={{ width: `${occPct}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Time Slots Grid */}
                    <div className="p-5 sm:p-6">
                      {!isDayOpen ? (
                          <div className="py-4 text-center text-xs text-slate-500">
                          Fuera de servicio el{' '}
                          <span className="font-medium capitalize">
                            {formatDateLongEs(selectedDate)}
                          </span>
                          {' · '}Días de servicio:{' '}
                          <span className="font-medium text-slate-700">
                            {restaurant.diasOperacion
                              .map((d) => WEEKDAY_SHORT_LABELS[d])
                              .join(', ')}
                          </span>
                          {!guestMode && (
                            <button
                              type="button"
                              onClick={() => setActiveTab('configuracion')}
                              className="ml-2 font-semibold text-teal-800 hover:underline cursor-pointer"
                            >
                              Abrir día en Configuración
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-9 gap-2.5">
                          {slots.map((slot) => {
                            const seatsForPlan = isSelectedPlanElite
                              ? slot.availableForElite
                              : slot.availableForStandard;
                            const hasEnoughSeats = seatsForPlan >= partyFilter;
                            const isClickable =
                              datePermission.allowed && slot.isSlotOpen && seatsForPlan > 0;

                            return (
                              <button
                                key={slot.hora}
                                type="button"
                                disabled={!isClickable}
                                onClick={() => handleOpenBookingModal(restaurant, slot)}
                                className={`min-h-[74px] p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between ${
                                  !slot.isSlotOpen
                                    ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                                    : !datePermission.allowed
                                      ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                                      : seatsForPlan <= 0
                                        ? 'bg-rose-50/40 border-rose-200/80 text-rose-800/70 cursor-not-allowed'
                                        : !hasEnoughSeats
                                          ? 'bg-amber-50/40 border-amber-200 text-slate-800 hover:border-amber-400 cursor-pointer'
                                          : isSelectedPlanElite
                                            ? 'bg-white border-amber-200/90 hover:border-amber-600 hover:bg-amber-50/40 text-slate-900 cursor-pointer'
                                            : 'bg-white border-slate-200 hover:border-teal-700 hover:bg-teal-50/30 text-slate-900 cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono text-xs font-bold tabular-nums">
                                    {formatTime12h(slot.hora)}
                                  </span>
                                </div>

                                <div className="space-y-0.5 mt-1.5">
                                  <div
                                    className={`font-mono text-xs font-semibold tabular-nums ${
                                      !slot.isSlotOpen
                                        ? 'text-slate-400'
                                        : seatsForPlan <= 0
                                          ? 'text-rose-700'
                                          : isSelectedPlanElite
                                            ? 'text-amber-800'
                                            : 'text-teal-800'
                                    }`}
                                  >
                                    {!slot.isSlotOpen
                                      ? 'Cerrado'
                                      : !datePermission.allowed
                                        ? 'Solo Elite'
                                        : seatsForPlan <= 0
                                          ? 'Lleno'
                                          : `${seatsForPlan} disp.`}
                                  </div>

                                  {slot.isSlotOpen && datePermission.allowed && seatsForPlan > 0 && (
                                    <div className="text-[10px] leading-tight text-slate-500 truncate">
                                      {!guestMode
                                        ? `${slot.totalUsed}/${slot.totalCap} ocup.`
                                        : `de ${slot.totalCap} lugares`}
                                    </div>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </article>
                );
              }
            )}
          </div>

          {/* Walk-in Restaurants (Open every day, no reservation required) */}
          <section
            aria-label="Restaurantes abiertos todos los días sin reservación"
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Abiertos todos los días · Sin reservación
                </h3>
                <p className="text-xs text-slate-600">
                  Acceso directo sin cita previa para todos los huéspedes del complejo.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 capitalize">
                {formatDateLongEs(selectedDate)}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900">La Pérgola</h4>
                  <span className="font-mono text-xs font-semibold text-teal-800 tabular-nums">
                    6:00 PM – 10:30 PM
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-800">
                  Tema de este día: {LA_PERGOLA_THEMES_BY_DOW[getDayOfWeekFromIso(selectedDate)]}
                </p>
                <p className="text-xs text-slate-500">
                  Cena Noches Tema · Todos los días · No requiere reservación
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900">La Concha</h4>
                  <span className="font-mono text-xs font-semibold text-teal-800 tabular-nums">
                    6:00 PM – 10:30 PM
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-800">
                  Servicio Buffet Internacional y a la Carta
                </p>
                <p className="text-xs text-slate-500">
                  Abierto todos los días · No requiere reservación
                </p>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Daily Agenda & Reservations Management */}
      {!guestMode && activeTab === 'agenda' && (
        <div className="space-y-5">
          {/* 4-Column KPI strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Reservaciones activas</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                {agendaKpis.totalRes}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Total comensales</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                {agendaKpis.totalCovers}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">All Inclusive / E.P.</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-teal-800">
                {agendaKpis.standardCovers}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs font-medium text-slate-500">Elite / Millonarios</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-amber-800">
                {agendaKpis.eliteCovers}
              </p>
            </div>
          </section>

          {/* Filters */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div className="relative lg:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={agendaSearch}
                  onChange={(e) => setAgendaSearch(e.target.value)}
                  placeholder="Buscar huésped, habitación o código..."
                  className="w-full h-10 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={agendaDate}
                  disabled={agendaShowAllUpcoming}
                  onChange={(e) => setAgendaDate(e.target.value)}
                  aria-label="Fecha de agenda"
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-200 rounded-lg disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>

              <select
                value={agendaRestFilter}
                onChange={(e) => setAgendaRestFilter(e.target.value)}
                aria-label="Filtrar agenda por restaurante"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Todos los restaurantes</option>
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>

              <select
                value={agendaPlanFilter}
                onChange={(e) =>
                  setAgendaPlanFilter(e.target.value as 'all' | 'standard' | 'elite')
                }
                aria-label="Filtrar agenda por categoría"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Todos los planes</option>
                <option value="standard">All Inclusive / E.P.</option>
                <option value="elite">Elite / Millonarios</option>
              </select>

              <select
                value={agendaStatusFilter}
                onChange={(e) =>
                  setAgendaStatusFilter(e.target.value as 'all' | RestaurantReservationStatus)
                }
                aria-label="Filtrar agenda por estado"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">Todos los estados</option>
                <option value="confirmada">Confirmada</option>
                <option value="sentada">En mesa</option>
                <option value="completada">Completada</option>
                <option value="cancelada">Cancelada</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-600">
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={agendaShowAllUpcoming}
                  onChange={(e) => setAgendaShowAllUpcoming(e.target.checked)}
                  className="w-4 h-4 accent-teal-700"
                />
                Mostrar toda la semana (próximos días)
              </label>

              <button
                type="button"
                onClick={handleExportAgendaCsv}
                disabled={filteredAgendaReservations.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Exportar CSV
              </button>
            </div>
          </section>

          {/* Reservations Table */}
          {filteredAgendaReservations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <UtensilsCrossed className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-base font-bold text-slate-900">Sin reservaciones registradas</h3>
              <p className="text-sm text-slate-600">
                No hay reservaciones que coincidan con la fecha o filtros seleccionados.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Fecha / Hora</th>
                      <th className="py-3 px-4">Restaurante</th>
                      <th className="py-3 px-4">Huésped y Hab.</th>
                      <th className="py-3 px-4">Plan</th>
                      <th className="py-3 px-4 text-right">Pers.</th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredAgendaReservations.map((res) => {
                      const restName =
                        restaurantById.get(res.restaurantId)?.nombre ?? res.restaurantId;
                      const planMeta = GUEST_PLAN_META[res.plan];
                      const statusMeta = RESERVATION_STATUS_META[res.estado];

                      return (
                        <tr
                          key={res.id}
                          className={`hover:bg-slate-50/70 transition-colors ${
                            res.estado === 'cancelada' ? 'opacity-60' : ''
                          }`}
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono font-bold text-slate-900 tabular-nums">
                              {formatTime12h(res.hora)}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {formatDateCompactEs(res.fecha)} · {res.codigo}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            {restName}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{res.huespedNombre}</div>
                            <div className="text-xs text-slate-500 font-mono tabular-nums">
                              Hab. {res.habitacionNumero}
                              {res.notas ? ` · ${res.notas}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className={`text-xs font-semibold ${planMeta.accentTextClass}`}>
                              {planMeta.label}
                            </div>
                            {res.usoCupoEliteLiberado && (
                              <div className="text-[11px] text-teal-700">Cupo Elite liberado</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {res.personas}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.textClass}`}
                            >
                              <span className={`w-2 h-2 rounded-full ${statusMeta.swatchClass}`} />
                              {statusMeta.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {res.estado === 'confirmada' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditReservation(res)}
                                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                                  >
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void updateRestaurantReservationStatus(res.id, 'sentada')
                                    }
                                    className="px-2.5 py-1 text-xs font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 cursor-pointer"
                                  >
                                    Sentar
                                  </button>
                                </>
                              )}
                              {res.estado === 'sentada' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void updateRestaurantReservationStatus(res.id, 'completada')
                                  }
                                  className="px-2.5 py-1 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 cursor-pointer"
                                >
                                  Completar
                                </button>
                              )}
                              {res.estado !== 'cancelada' && res.estado !== 'completada' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void updateRestaurantReservationStatus(res.id, 'cancelada')
                                  }
                                  className="px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Admin Configuration */}
      {!guestMode && activeTab === 'configuracion' && <RestaurantAdminConfigPanel />}

      {/* Booking Modal */}
      {bookingTarget && modalLiveSlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 id="booking-modal-title" className="text-base font-bold text-slate-900">
                  {confirmedReservation
                    ? 'Reservación confirmada'
                    : `Reservar en ${bookingTarget.restaurant.nombre}`}
                </h3>
                <p className="text-xs text-slate-500 capitalize">
                  {formatDateLongEs(bookingTarget.fecha)} ·{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {formatTime12h(bookingTarget.slot.hora)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingTarget(null)}
                aria-label="Cerrar modal de reservación"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              {confirmedReservation ? (
                <div className="space-y-5 text-center py-2">
                  <CheckCircle2 className="w-12 h-12 text-teal-700 mx-auto" />
                  <div className="space-y-1">
                    <p className="font-mono text-xs font-semibold text-teal-800">
                      Código {confirmedReservation.codigo}
                    </p>
                    <h4 className="text-lg font-bold text-slate-900">
                      {bookingTarget.restaurant.nombre} · {formatTime12h(confirmedReservation.hora)}
                    </h4>
                    <p className="text-sm text-slate-600 capitalize">
                      {formatDateLongEs(confirmedReservation.fecha)}
                    </p>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Huésped</span>
                      <span className="font-semibold text-slate-900">
                        {confirmedReservation.huespedNombre}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Habitación</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {confirmedReservation.habitacionNumero}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Plan</span>
                      <span className="font-semibold text-slate-900">
                        {GUEST_PLAN_META[confirmedReservation.plan].label}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Comensales</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {confirmedReservation.personas} personas
                      </span>
                    </div>
                    {confirmedReservation.usoCupoEliteLiberado && (
                      <p className="pt-1 border-t border-slate-200 text-teal-800 font-medium">
                        Confirmado aprovechando espacios Elite liberados del mismo día.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-center gap-2.5 pt-2">
                    {guestMode ? (
                      <button
                        type="button"
                        onClick={() => {
                          setBookingTarget(null);
                          setGuestTab('mis_reservaciones');
                        }}
                        className="px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                      >
                        Ver mi reservación
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setBookingTarget(null)}
                        className="px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                      >
                        Listo
                      </button>
                    )}
                    {!guestMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setBookingTarget(null);
                          setAgendaDate(confirmedReservation.fecha);
                          setAgendaShowAllUpcoming(false);
                          setActiveTab('agenda');
                        }}
                        className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Ver en Agenda
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmitBooking(e)} className="space-y-4">
                  {/* Live Slot Breakdown */}
                  <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div>
                      <span className="text-slate-500 block">Capacidad turno</span>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {modalLiveSlot.totalCap} lugares
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Reservados</span>
                      <span className="font-mono font-bold text-slate-700 tabular-nums">
                        {modalLiveSlot.totalUsed} pax
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Disponibles</span>
                      <span className="font-mono font-bold text-teal-800 tabular-nums">
                        {modalMaxSeats} lugares
                      </span>
                    </div>
                  </div>

                  {bookingError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 font-medium">
                      {bookingError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Plan del huésped
                      </label>
                      {guestMode && guestSession ? (
                        <div className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 flex items-center justify-between gap-2">
                          <span className="font-semibold">
                            {GUEST_PLAN_META[effectiveSelectedPlan].label}
                          </span>
                          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </div>
                      ) : (
                        <select
                          value={bookingPlan}
                          onChange={(e) => setBookingPlan(e.target.value as GuestPlanType)}
                          className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                        >
                          {GUEST_PLAN_ORDER.map((plan) => (
                            <option key={plan} value={plan}>
                              {GUEST_PLAN_META[plan].label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Comensales (máx. {bookingForceAdmin ? modalMaxSeats : restaurantRules.maxPersonasPorReservacion} pax)
                      </label>
                      <div className="flex items-center h-10 border border-slate-300 rounded-lg px-2 justify-between bg-white">
                        <button
                          type="button"
                          onClick={() => setBookingPartySize((p) => Math.max(1, p - 1))}
                          className="w-7 h-7 rounded flex items-center justify-center text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-mono text-sm font-bold tabular-nums text-slate-900 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {bookingPartySize} pax
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setBookingPartySize((p) =>
                              Math.min(Math.max(1, modalMaxBookableParty), p + 1)
                            )
                          }
                          disabled={bookingPartySize >= modalMaxBookableParty}
                          className="w-7 h-7 rounded flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Número de habitación
                      </label>
                      {guestMode && guestSession ? (
                        <div className="w-full h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 flex items-center justify-between gap-2">
                          <span className="font-bold">{guestSession.roomNumero}</span>
                          <span className="inline-flex items-center gap-1 font-sans text-[11px] text-slate-500">
                            <Lock className="w-3 h-3" />
                            Fijada
                          </span>
                        </div>
                      ) : (
                        <>
                          <input
                            type="text"
                            required
                            list="inhouse-rooms-list"
                            value={bookingRoomNumber}
                            onChange={(e) => handleRoomInputChange(e.target.value)}
                            placeholder="Ej. 5104"
                            className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                          />
                          <datalist id="inhouse-rooms-list">
                            {inHouseOptions.map((opt) => (
                              <option
                                key={opt.roomId}
                                value={opt.roomNumero}
                                label={`${opt.guestName} · ${opt.edificio}`}
                              />
                            ))}
                          </datalist>
                        </>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Nombre del huésped
                      </label>
                      <input
                        type="text"
                        required
                        value={bookingGuestName}
                        onChange={(e) => setBookingGuestName(e.target.value)}
                        placeholder="Nombre completo"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Notas, alergias u ocasión especial (opcional)
                    </label>
                    <input
                      type="text"
                      value={bookingNotes}
                      onChange={(e) => setBookingNotes(e.target.value)}
                      placeholder="Ej. Sin gluten, aniversario, silla alta..."
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  {!guestMode && (
                    <label className="flex items-center gap-2 text-xs text-slate-600 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bookingForceAdmin}
                        onChange={(e) => setBookingForceAdmin(e.target.checked)}
                        className="w-4 h-4 accent-teal-700"
                      />
                      Autorizar excepción de administrador (usar cualquier espacio libre del turno)
                    </label>
                  )}

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setBookingTarget(null)}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={bookingSubmitting || modalMaxSeats <= 0}
                      className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      {bookingSubmitting ? 'Confirmando...' : 'Confirmar reservación'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modify Reservation Modal (Guest self-service & Admin) */}
      {editingReservation && editModalContext && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-res-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] font-bold text-teal-800">
                  {editingReservation.codigo} · Hab. {editingReservation.habitacionNumero}
                </p>
                <h3 id="edit-res-modal-title" className="text-base font-bold text-slate-900">
                  Modificar reservación · {editModalContext.restaurant.nombre}
                </h3>
                <p className="text-xs text-slate-500 capitalize">
                  {formatDateLongEs(editingReservation.fecha)} · Plan{' '}
                  <strong className={GUEST_PLAN_META[editModalContext.livePlan].accentTextClass}>
                    {GUEST_PLAN_META[editModalContext.livePlan].label}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingReservation(null)}
                aria-label="Cerrar modal de modificación"
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmitEditReservation(e)}
              className="p-6 overflow-y-auto space-y-5"
            >
              {editError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-900">
                  {editError}
                </div>
              )}

              {/* Party Size Editor (up to 5 pax per table) */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Número de comensales
                  </label>
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    Máx. {restaurantRules.maxPersonasPorReservacion} pax por mesa
                  </span>
                </div>
                <div className="flex items-center justify-between h-12 border border-slate-300 rounded-xl px-3 bg-white">
                  <button
                    type="button"
                    onClick={() => setEditPartySize((p) => Math.max(1, p - 1))}
                    disabled={editPartySize <= 1}
                    aria-label="Quitar comensal"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <div className="text-center">
                    <span className="font-mono text-base font-bold tabular-nums text-slate-900 inline-flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-slate-400" />
                      {editPartySize} {editPartySize === 1 ? 'comensal' : 'comensales'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditPartySize((p) =>
                        Math.min(
                          guestMode
                            ? restaurantRules.maxPersonasPorReservacion
                            : Math.max(restaurantRules.maxPersonasPorReservacion, editModalContext.selectedSlotSeats),
                          p + 1
                        )
                      )
                    }
                    disabled={
                      guestMode
                        ? editPartySize >= restaurantRules.maxPersonasPorReservacion
                        : editPartySize >= Math.max(1, editModalContext.selectedSlotSeats)
                    }
                    aria-label="Añadir comensal"
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                {editPartySize > editModalContext.selectedSlotSeats && (
                  <p className="text-xs text-amber-800 font-medium">
                    El horario de {formatTime12h(editHora)} solo tiene{' '}
                    {editModalContext.selectedSlotSeats}{' '}
                    {editModalContext.selectedSlotSeats === 1
                      ? 'espacio disponible'
                      : 'espacios disponibles'}
                    . Selecciona otro horario abajo o ajusta los comensales.
                  </p>
                )}
              </div>

              {/* Time Slot Switcher */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Cambiar horario (turnos con disponibilidad)
                  </label>
                  <span className="text-[11px] text-slate-500">
                    Actual: {formatTime12h(editingReservation.hora)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {editModalContext.slots.map((slot) => {
                    const seatsForPlan = !guestMode
                      ? slot.totalRemaining
                      : editModalContext.elite
                        ? slot.availableForElite
                        : slot.availableForStandard;
                    const canFit = slot.isSlotOpen && seatsForPlan >= editPartySize;
                    const isSelected = editHora === slot.hora;
                    const isOriginal = editingReservation.hora === slot.hora;

                    return (
                      <button
                        key={slot.hora}
                        type="button"
                        disabled={!canFit}
                        onClick={() => {
                          setEditHora(slot.hora);
                          setEditError(null);
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-colors ${
                          isSelected && canFit
                            ? 'bg-slate-900 border-slate-900 text-white cursor-pointer'
                            : canFit
                              ? 'bg-white border-slate-200 text-slate-900 hover:border-teal-700 cursor-pointer'
                              : 'bg-slate-50 border-slate-200/70 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-xs font-bold tabular-nums">
                            {formatTime12h(slot.hora)}
                          </span>
                          {isOriginal && (
                            <span
                              className={`text-[10px] font-medium ${
                                isSelected && canFit ? 'text-teal-300' : 'text-teal-700'
                              }`}
                            >
                              Actual
                            </span>
                          )}
                        </div>
                        <span
                          className={`block text-[11px] font-mono tabular-nums mt-0.5 ${
                            isSelected && canFit
                              ? 'text-slate-300'
                              : canFit
                                ? 'text-slate-500'
                                : 'text-slate-400'
                          }`}
                        >
                          {!slot.isSlotOpen
                            ? 'Cerrado'
                            : seatsForPlan <= 0
                              ? 'Lleno'
                              : `${seatsForPlan} disp.`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Notas o peticiones especiales (opcional)
                </label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Ej. Silla alta, aniversario, alergia..."
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingReservation(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={
                    editSubmitting ||
                    editPartySize < 1 ||
                    editPartySize > editModalContext.selectedSlotSeats ||
                    (editPartySize === editingReservation.personas &&
                      editHora === editingReservation.hora &&
                      editNotes.trim() === editingReservation.notas.trim())
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  {editSubmitting ? 'Guardando...' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  if (guestMode) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <span className="text-lg font-bold tracking-tight text-slate-900">CID</span>
            <span className="text-slate-300" aria-hidden="true">
              /
            </span>
            <span className="text-sm font-medium text-slate-600">Restaurantes</span>
          </div>
          {isPreview && onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver al panel
            </button>
          )}
        </header>
        <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-8">{content}</main>
        <footer className="border-t border-slate-200 bg-white py-4 px-6 text-center text-xs text-slate-500">
          CID · Reservaciones de Restaurantes · Servicio de 5:30 PM a 9:30 PM
        </footer>
      </div>
    );
  }

  return content;
}
