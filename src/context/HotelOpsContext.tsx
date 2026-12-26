import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import { auth } from '../firebase';
import {
  createGuestRequestDoc,
  deleteGuestRequestDoc,
  subscribeToGuestRequests,
  updateGuestRequestDoc,
} from '../services/guestRequestService';
import { hotelOpsRepository } from '../services/hotelOpsRepository';
import type {
  Camarista,
  CreateRestaurantReservationInput,
  CreateStayInput,
  CsvImportResult,
  Estancia,
  GuestPlanType,
  GuestRequest,
  GuestRequestInput,
  GuestRequestStatus,
  GuestRequestUpdateInput,
  Hotel,
  HotelOpsSnapshot,
  Huesped,
  MaintenanceTicket,
  MaintenanceTicketInput,
  OpsAlert,
  RestaurantConfig,
  RestaurantDailyOverride,
  RestaurantReservation,
  RestaurantReservationRules,
  RestaurantReservationStatus,
  Room,
  RoomAssignment,
  RoomInput,
  RoomStatus,
  RoomStatusHistoryEntry,
  RoomSurveyResponse,
  RoomSurveySubmissionInput,
  UpdateRestaurantReservationInput,
} from '../types/hotelOps';

interface HotelOpsContextValue {
  currentUserId: string | null;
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
  unreadAlerts: OpsAlert[];
  restaurants: RestaurantConfig[];
  restaurantOverrides: RestaurantDailyOverride[];
  restaurantReservations: RestaurantReservation[];
  restaurantRules: RestaurantReservationRules;
  loading: boolean;
  error: string | null;
  hotelById: Map<string, Hotel>;
  roomById: Map<string, Room>;
  camaristaById: Map<string, Camarista>;
  huespedById: Map<string, Huesped>;
  restaurantById: Map<string, RestaurantConfig>;
  assignmentByRoomId: Map<string, string>;
  historyByRoomId: Map<string, RoomStatusHistoryEntry[]>;
  reload: () => Promise<void>;
  createRoom: (input: RoomInput) => Promise<Room>;
  updateRoom: (roomId: string, input: RoomInput) => Promise<Room>;
  deleteRoom: (roomId: string) => Promise<void>;
  changeRoomStatus: (roomId: string, newStatus: RoomStatus) => Promise<void>;
  assignCamarista: (roomId: string, camaristaId: string | null) => Promise<void>;
  assignCamaristaByFloor: (params: {
    hotelId: string;
    edificio: string;
    piso: number;
    camaristaId: string | null;
  }) => Promise<number>;
  importRoomsCsv: (csvText: string, defaultHotelId?: string) => Promise<CsvImportResult>;
  exportRoomsCsv: (targetRooms?: Room[]) => string;
  // Mantenimiento
  createTicket: (input: MaintenanceTicketInput) => Promise<void>;
  updateTicket: (
    ticketId: string,
    patch: Partial<
      Pick<MaintenanceTicket, 'estado' | 'prioridad' | 'responsable' | 'titulo' | 'descripcion'>
    >
  ) => Promise<void>;
  // Recepción
  createStay: (input: CreateStayInput) => Promise<void>;
  reassignStayRoom: (stayId: string, newRoomId: string) => Promise<void>;
  checkInStay: (
    stayId: string,
    plan?: GuestPlanType,
    acompanantes?: string[]
  ) => Promise<void>;
  updateStayPlan: (
    stayId: string,
    plan: GuestPlanType,
    acompanantes?: string[]
  ) => Promise<void>;
  checkOutStay: (stayId: string) => Promise<void>;
  // Encuestas por habitación
  submitRoomSurvey: (input: RoomSurveySubmissionInput) => Promise<RoomSurveyResponse>;
  dismissAlert: (alertId: string) => Promise<void>;
  // Solicitudes
  createGuestRequest: (input: GuestRequestInput) => Promise<void>;
  updateGuestRequest: (requestId: string, patch: GuestRequestUpdateInput) => Promise<void>;
  updateGuestRequestStatus: (requestId: string, estado: GuestRequestStatus) => Promise<void>;
  deleteGuestRequest: (requestId: string) => Promise<void>;
  // Reservaciones de Restaurantes
  createRestaurantReservation: (
    input: CreateRestaurantReservationInput
  ) => Promise<RestaurantReservation>;
  updateRestaurantReservation: (
    reservationId: string,
    patch: UpdateRestaurantReservationInput
  ) => Promise<RestaurantReservation>;
  updateRestaurantReservationStatus: (
    reservationId: string,
    estado: RestaurantReservationStatus
  ) => Promise<void>;
  updateRestaurantConfig: (
    restaurantId: string,
    patch: Partial<Omit<RestaurantConfig, 'id'>>
  ) => Promise<void>;
  createRestaurant: (input: Omit<RestaurantConfig, 'id'>) => Promise<void>;
  saveRestaurantDailyOverride: (override: RestaurantDailyOverride) => Promise<void>;
  updateRestaurantRules: (patch: Partial<RestaurantReservationRules>) => Promise<void>;
}

const HotelOpsContext = createContext<HotelOpsContextValue | null>(null);

export function HotelOpsProvider({ children }: { children: React.ReactNode }) {
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [camaristas, setCamaristas] = useState<Camarista[]>([]);
  const [responsablesMantenimiento, setResponsablesMantenimiento] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<RoomAssignment[]>([]);
  const [history, setHistory] = useState<RoomStatusHistoryEntry[]>([]);
  const [tickets, setTickets] = useState<MaintenanceTicket[]>([]);
  const [huespedes, setHuespedes] = useState<Huesped[]>([]);
  const [estancias, setEstancias] = useState<Estancia[]>([]);
  const [roomSurveys, setRoomSurveys] = useState<RoomSurveyResponse[]>([]);
  const [solicitudes, setSolicitudes] = useState<GuestRequest[]>([]);
  const [alerts, setAlerts] = useState<OpsAlert[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantConfig[]>([]);
  const [restaurantOverrides, setRestaurantOverrides] = useState<RestaurantDailyOverride[]>([]);
  const [restaurantReservations, setRestaurantReservations] = useState<RestaurantReservation[]>([]);
  const [restaurantRules, setRestaurantRules] = useState<RestaurantReservationRules>({
    maxDiasAnticipacionEstandar: 1,
    maxDiasAnticipacionElite: 6,
    maxReservacionesPorDiaPorHabitacion: 1,
    maxPersonasPorReservacion: 5,
    limiteSemanalElite: null,
    liberarCupoEliteMismoDia: true,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const hasRemoteGuestRequestsRef = useRef(false);

  const applySnapshot = useCallback((snapshot: HotelOpsSnapshot) => {
    setHotels(snapshot.hotels);
    setRooms(snapshot.rooms);
    setCamaristas(snapshot.camaristas);
    setResponsablesMantenimiento(snapshot.responsablesMantenimiento);
    setAssignments(snapshot.assignments);
    setHistory(snapshot.history);
    setTickets(snapshot.tickets);
    setHuespedes(snapshot.huespedes);
    setEstancias(snapshot.estancias);
    setRoomSurveys(snapshot.roomSurveys);
    if (!hasRemoteGuestRequestsRef.current) {
      setSolicitudes(snapshot.solicitudes);
    }
    setAlerts(snapshot.alerts);
    setRestaurants(snapshot.restaurants);
    setRestaurantOverrides(snapshot.restaurantOverrides);
    setRestaurantReservations(snapshot.restaurantReservations);
    setRestaurantRules(snapshot.restaurantRules);
  }, []);

  useEffect(() => {
    const unsub = onIdTokenChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const authUid = authUser?.uid ?? null;
  const authEmailVerified = Boolean(authUser?.emailVerified);
  useEffect(() => {
    if (!authReady) return;
    if (!authUid || !authEmailVerified) {
      hasRemoteGuestRequestsRef.current = false;
      setSolicitudes([]);
      return;
    }

    hasRemoteGuestRequestsRef.current = true;
    const unsub = subscribeToGuestRequests(
      (list) => {
        setSolicitudes(list);
      },
      (err) => {
        console.error('Error al sincronizar solicitudes:', err);
      }
    );
    return () => {
      unsub();
    };
  }, [authReady, authUid, authEmailVerified]);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snapshot = await hotelOpsRepository.loadInitialSnapshot();
      applySnapshot(snapshot);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los datos operativos del complejo.'
      );
    } finally {
      setLoading(false);
    }
  }, [applySnapshot]);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const hotelById = useMemo(() => new Map(hotels.map((h) => [h.id, h])), [hotels]);
  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const camaristaById = useMemo(() => new Map(camaristas.map((c) => [c.id, c])), [camaristas]);
  const huespedById = useMemo(() => new Map(huespedes.map((g) => [g.id, g])), [huespedes]);
  const restaurantById = useMemo(() => new Map(restaurants.map((r) => [r.id, r])), [restaurants]);

  const assignmentByRoomId = useMemo(
    () => new Map(assignments.map((a) => [a.roomId, a.camaristaId])),
    [assignments]
  );

  const historyByRoomId = useMemo(() => {
    const map = new Map<string, RoomStatusHistoryEntry[]>();
    for (const entry of history) {
      const list = map.get(entry.roomId);
      if (list) {
        list.push(entry);
      } else {
        map.set(entry.roomId, [entry]);
      }
    }
    return map;
  }, [history]);

  const unreadAlerts = useMemo(() => alerts.filter((a) => !a.leida), [alerts]);

  const createRoom = useCallback(async (input: RoomInput): Promise<Room> => {
    const created = await hotelOpsRepository.createRoom(input);
    setRooms((prev) => [...prev, created]);
    return created;
  }, []);

  const updateRoom = useCallback(
    async (roomId: string, input: RoomInput): Promise<Room> => {
      const updated = await hotelOpsRepository.updateRoom(roomId, input);
      const snapshot = await hotelOpsRepository.loadInitialSnapshot();
      applySnapshot(snapshot);
      return updated;
    },
    [applySnapshot]
  );

  const deleteRoom = useCallback(async (roomId: string): Promise<void> => {
    await hotelOpsRepository.deleteRoom(roomId);
    setRooms((prev) => prev.filter((r) => r.id !== roomId));
    setAssignments((prev) => prev.filter((a) => a.roomId !== roomId));
    setHistory((prev) => prev.filter((h) => h.roomId !== roomId));
  }, []);

  const changeRoomStatus = useCallback(
    async (roomId: string, newStatus: RoomStatus): Promise<void> => {
      const { room, historyEntry } = await hotelOpsRepository.changeRoomStatus(roomId, newStatus);
      setRooms((prev) => prev.map((r) => (r.id === roomId ? room : r)));
      if (historyEntry) {
        setHistory((prev) => [historyEntry, ...prev]);
      }
    },
    []
  );

  const assignCamarista = useCallback(
    async (roomId: string, camaristaId: string | null): Promise<void> => {
      const updated = await hotelOpsRepository.assignCamarista(roomId, camaristaId);
      setAssignments((prev) => {
        const without = prev.filter((a) => a.roomId !== roomId);
        return updated ? [...without, updated] : without;
      });
    },
    []
  );

  const assignCamaristaByFloor = useCallback(
    async (params: {
      hotelId: string;
      edificio: string;
      piso: number;
      camaristaId: string | null;
    }): Promise<number> => {
      const { updatedRoomIds, assignments: nextAssignments } =
        await hotelOpsRepository.assignCamaristaByFloor(params);
      setAssignments(nextAssignments);
      return updatedRoomIds.length;
    },
    []
  );

  const importRoomsCsv = useCallback(
    async (csvText: string, defaultHotelId?: string): Promise<CsvImportResult> => {
      const { result, rooms: nextRooms } = await hotelOpsRepository.importRoomsFromCsv(
        csvText,
        defaultHotelId
      );
      setRooms(nextRooms);
      return result;
    },
    []
  );

  const exportRoomsCsv = useCallback(
    (targetRooms?: Room[]): string => {
      return hotelOpsRepository.exportRoomsToCsv(targetRooms ?? rooms, hotels);
    },
    [rooms, hotels]
  );

  const createTicket = useCallback(
    async (input: MaintenanceTicketInput): Promise<void> => {
      const snapshot = await hotelOpsRepository.createTicket(input);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const updateTicket = useCallback(
    async (
      ticketId: string,
      patch: Partial<
        Pick<MaintenanceTicket, 'estado' | 'prioridad' | 'responsable' | 'titulo' | 'descripcion'>
      >
    ): Promise<void> => {
      const snapshot = await hotelOpsRepository.updateTicket(ticketId, patch);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const createStay = useCallback(
    async (input: CreateStayInput): Promise<void> => {
      const snapshot = await hotelOpsRepository.createStay(input);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const reassignStayRoom = useCallback(
    async (stayId: string, newRoomId: string): Promise<void> => {
      const snapshot = await hotelOpsRepository.reassignStayRoom(stayId, newRoomId);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const checkInStay = useCallback(
    async (stayId: string, plan?: GuestPlanType, acompanantes?: string[]): Promise<void> => {
      const snapshot = await hotelOpsRepository.checkInStay(stayId, plan, acompanantes);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const updateStayPlan = useCallback(
    async (stayId: string, plan: GuestPlanType, acompanantes?: string[]): Promise<void> => {
      const snapshot = await hotelOpsRepository.updateStayPlan(stayId, plan, acompanantes);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const checkOutStay = useCallback(
    async (stayId: string): Promise<void> => {
      const snapshot = await hotelOpsRepository.checkOutStay(stayId);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const submitRoomSurvey = useCallback(
    async (input: RoomSurveySubmissionInput): Promise<RoomSurveyResponse> => {
      const { survey, snapshot } = await hotelOpsRepository.submitRoomSurvey(input);
      applySnapshot(snapshot);
      return survey;
    },
    [applySnapshot]
  );

  const dismissAlert = useCallback(
    async (alertId: string): Promise<void> => {
      const snapshot = await hotelOpsRepository.dismissAlert(alertId);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const createGuestRequest = useCallback(
    async (input: GuestRequestInput): Promise<void> => {
      if (!authUid) {
        throw new Error('Inicia sesión para guardar solicitudes de huéspedes.');
      }
      await createGuestRequestDoc(authUid, input);
    },
    [authUid]
  );

  const updateGuestRequest = useCallback(
    async (requestId: string, patch: GuestRequestUpdateInput): Promise<void> => {
      if (!authUid) {
        throw new Error('Inicia sesión para editar solicitudes de huéspedes.');
      }
      await updateGuestRequestDoc(requestId, patch);
    },
    [authUid]
  );

  const updateGuestRequestStatus = useCallback(
    async (requestId: string, estado: GuestRequestStatus): Promise<void> => {
      if (!authUid) {
        throw new Error('Inicia sesión para actualizar solicitudes de huéspedes.');
      }
      await updateGuestRequestDoc(requestId, { estado });
    },
    [authUid]
  );

  const deleteGuestRequest = useCallback(
    async (requestId: string): Promise<void> => {
      if (!authUid) {
        throw new Error('Inicia sesión para eliminar solicitudes de huéspedes.');
      }
      await deleteGuestRequestDoc(requestId);
      setAlerts((prev) =>
        prev.filter((a) => !(a.tipoAccion === 'solicitud' && a.referenciaId === requestId))
      );
    },
    [authUid]
  );

  const createRestaurantReservation = useCallback(
    async (input: CreateRestaurantReservationInput): Promise<RestaurantReservation> => {
      const { reservation, snapshot } = await hotelOpsRepository.createRestaurantReservation(input);
      applySnapshot(snapshot);
      return reservation;
    },
    [applySnapshot]
  );

  const updateRestaurantReservation = useCallback(
    async (
      reservationId: string,
      patch: UpdateRestaurantReservationInput
    ): Promise<RestaurantReservation> => {
      const { reservation, snapshot } = await hotelOpsRepository.updateRestaurantReservation(
        reservationId,
        patch
      );
      applySnapshot(snapshot);
      return reservation;
    },
    [applySnapshot]
  );

  const updateRestaurantReservationStatus = useCallback(
    async (reservationId: string, estado: RestaurantReservationStatus): Promise<void> => {
      const snapshot = await hotelOpsRepository.updateRestaurantReservationStatus(
        reservationId,
        estado
      );
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const updateRestaurantConfig = useCallback(
    async (restaurantId: string, patch: Partial<Omit<RestaurantConfig, 'id'>>): Promise<void> => {
      const snapshot = await hotelOpsRepository.updateRestaurantConfig(restaurantId, patch);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const createRestaurant = useCallback(
    async (input: Omit<RestaurantConfig, 'id'>): Promise<void> => {
      const snapshot = await hotelOpsRepository.createRestaurant(input);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const saveRestaurantDailyOverride = useCallback(
    async (override: RestaurantDailyOverride): Promise<void> => {
      const snapshot = await hotelOpsRepository.saveRestaurantDailyOverride(override);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const updateRestaurantRules = useCallback(
    async (patch: Partial<RestaurantReservationRules>): Promise<void> => {
      const snapshot = await hotelOpsRepository.updateRestaurantRules(patch);
      applySnapshot(snapshot);
    },
    [applySnapshot]
  );

  const value = useMemo<HotelOpsContextValue>(
    () => ({
      hotels,
      rooms,
      camaristas,
      responsablesMantenimiento,
      currentUserId: authUid,
      assignments,
      history,
      tickets,
      huespedes,
      estancias,
      roomSurveys,
      solicitudes,
      alerts,
      unreadAlerts,
      restaurants,
      restaurantOverrides,
      restaurantReservations,
      restaurantRules,
      loading,
      error,
      hotelById,
      roomById,
      camaristaById,
      huespedById,
      restaurantById,
      assignmentByRoomId,
      historyByRoomId,
      reload: loadSnapshot,
      createRoom,
      updateRoom,
      deleteRoom,
      changeRoomStatus,
      assignCamarista,
      assignCamaristaByFloor,
      importRoomsCsv,
      exportRoomsCsv,
      createTicket,
      updateTicket,
      createStay,
      reassignStayRoom,
      checkInStay,
      updateStayPlan,
      checkOutStay,
      submitRoomSurvey,
      dismissAlert,
      createGuestRequest,
      updateGuestRequest,
      updateGuestRequestStatus,
      deleteGuestRequest,
      createRestaurantReservation,
      updateRestaurantReservation,
      updateRestaurantReservationStatus,
      updateRestaurantConfig,
      createRestaurant,
      saveRestaurantDailyOverride,
      updateRestaurantRules,
    }),
    [
      authUid,
      hotels,
      rooms,
      camaristas,
      responsablesMantenimiento,
      assignments,
      history,
      tickets,
      huespedes,
      estancias,
      roomSurveys,
      solicitudes,
      alerts,
      unreadAlerts,
      restaurants,
      restaurantOverrides,
      restaurantReservations,
      restaurantRules,
      loading,
      error,
      hotelById,
      roomById,
      camaristaById,
      huespedById,
      restaurantById,
      assignmentByRoomId,
      historyByRoomId,
      loadSnapshot,
      createRoom,
      updateRoom,
      deleteRoom,
      changeRoomStatus,
      assignCamarista,
      assignCamaristaByFloor,
      importRoomsCsv,
      exportRoomsCsv,
      createTicket,
      updateTicket,
      createStay,
      reassignStayRoom,
      checkInStay,
      updateStayPlan,
      checkOutStay,
      submitRoomSurvey,
      dismissAlert,
      createGuestRequest,
      updateGuestRequest,
      updateGuestRequestStatus,
      deleteGuestRequest,
      createRestaurantReservation,
      updateRestaurantReservation,
      updateRestaurantReservationStatus,
      updateRestaurantConfig,
      createRestaurant,
      saveRestaurantDailyOverride,
      updateRestaurantRules,
    ]
  );

  return <HotelOpsContext.Provider value={value}>{children}</HotelOpsContext.Provider>;
}

export function useHotelOps(): HotelOpsContextValue {
  const ctx = useContext(HotelOpsContext);
  if (!ctx) {
    throw new Error('useHotelOps debe utilizarse dentro de HotelOpsProvider.');
  }
  return ctx;
}
