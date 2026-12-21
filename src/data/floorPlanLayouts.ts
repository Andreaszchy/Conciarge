import { formatRoomNumber } from '../types/hotelOps';

/**
 * Representación de una celda en el plano esquemático sin fondo:
 * - string (p. ej. "4047", "0416"): número de habitación (normalizado a 4 dígitos si tenía 3)
 * - "E": escaleras
 * - null: espacio vacío (retranqueo arquitectónico del edificio)
 */
export type FloorPlanCell = string | 'E' | null;

export interface FloorPlanRow {
  piso: number;
  label?: string;
  cells: FloorPlanCell[];
}

export interface FloorPlanWingBlock {
  id: string;
  title: string;
  subtitle?: string;
  /** Columnas que ocupa esta ala dentro del plano de la sección */
  columns: number;
  rows: FloorPlanRow[];
}

export interface FloorPlanSection {
  id: string;
  hotelId: 'castilla' | 'moro';
  /** Nombre corto para filtros / pestañas */
  shortLabel: string;
  /** Nombre del edificio en el catálogo */
  edificio: string;
  /** Título de la vista / bloque */
  title: string;
  /** Etiqueta inferior opcional (p. ej. referencia de escaleras) */
  footnote?: string;
  /** Alas alineadas por fila de piso (1 para la mayoría, 3 para Torre El Moro) */
  wings: FloorPlanWingBlock[];
  /** Si se muestra un encabezado de columna "PISO" sticky a la izquierda */
  showFloorLabels: boolean;
}

function padRow(cells: FloorPlanCell[]): FloorPlanCell[] {
  return cells.map((c) => {
    if (c === null || c === 'E') return c;
    return formatRoomNumber(c);
  });
}

function rangeDesc(start: number, end: number, skip: number[] = []): string[] {
  const skipSet = new Set(skip);
  const out: string[] = [];
  for (let n = start; n >= end; n -= 1) {
    if (!skipSet.has(n)) out.push(String(n));
  }
  return out;
}

function rangeAsc(start: number, end: number, skip: number[] = []): string[] {
  const skipSet = new Set(skip);
  const out: string[] = [];
  for (let n = start; n <= end; n += 1) {
    if (!skipSet.has(n)) out.push(String(n));
  }
  return out;
}

function buildTorreCastillaRows(): FloorPlanRow[] {
  const rows: FloorPlanRow[] = [];
  const topFloors = [21, 19, 18, 17, 16];
  for (const piso of topFloors) {
    const base = piso * 100;
    const nums = rangeAsc(base + 1, base + 4);
    const trailingNulls: FloorPlanCell[] = Array(12).fill(null);
    rows.push({
      piso,
      cells: padRow([...nums, ...trailingNulls]),
    });
  }

  const midFloors = [15, 14, 12, 9, 8, 7, 6];
  for (const piso of midFloors) {
    const base = piso >= 12 ? piso * 100 : piso * 1000 + 100;
    const nums = rangeAsc(base + 1, base + 17, [base + 13]);
    rows.push({
      piso,
      cells: padRow(nums),
    });
  }

  // Piso 5: 5101 a 5112 (12 habitaciones + 4 espacios vacíos a la derecha)
  rows.push({
    piso: 5,
    cells: padRow([...rangeAsc(5101, 5112), null, null, null, null]),
  });

  return rows;
}

function buildAmpliacionCastillaRows(): FloorPlanRow[] {
  return [4, 3, 2, 1].map((piso) => {
    const base = piso * 100;
    const nums = rangeDesc(base + 16, base + 1, [base + 13]);
    return {
      piso,
      cells: padRow(['E', ...nums]),
    };
  });
}

function buildAmpliacionMoroRows(): FloorPlanRow[] {
  return [4, 3, 2, 1].map((piso) => {
    const base = piso * 100;
    if (piso === 2) {
      return {
        piso,
        cells: padRow([null, null, ...rangeDesc(base + 22, base + 17)]),
      };
    }
    return {
      piso,
      cells: padRow(rangeDesc(base + 24, base + 17)),
    };
  });
}

const TORRE_MORO_FLOORS = [
  28, 27, 26, 25, 24, 23, 22, 21, 19, 18, 17, 16, 15, 14, 12, 9, 8, 7, 6, 5, 4,
];

function torreMoroBase(piso: number): number {
  return piso >= 12 ? piso * 100 : piso * 1000 + 100;
}

function buildTorreMoroGrutaRows(): FloorPlanRow[] {
  return TORRE_MORO_FLOORS.map((piso) => {
    if (piso === 28) {
      return {
        piso,
        cells: padRow([null, null, null, null, '2823', '2822']),
      };
    }
    const base = torreMoroBase(piso);
    return {
      piso,
      cells: padRow(rangeDesc(base + 30, base + 25)),
    };
  });
}

function buildTorreMoroConchaRows(): FloorPlanRow[] {
  return TORRE_MORO_FLOORS.map((piso) => {
    const base = torreMoroBase(piso);
    if (piso === 28) {
      return { piso, cells: padRow(['2821', '2820']) };
    }
    if (piso === 27 || piso === 26 || piso === 14) {
      return { piso, cells: padRow([String(base + 24), String(base + 23)]) };
    }
    return { piso, cells: padRow([String(base + 24), null]) };
  });
}

function buildTorreMoroAlbercaMoroRows(): FloorPlanRow[] {
  return TORRE_MORO_FLOORS.map((piso) => {
    const base = torreMoroBase(piso);
    if (piso === 28) {
      return { piso, cells: padRow(['2819', '2818', null, null, null]) };
    }
    if (piso === 27 || piso === 26) {
      return {
        piso,
        cells: padRow([
          String(base + 22),
          String(base + 21),
          String(base + 19),
          String(base + 18),
          null,
        ]),
      };
    }
    if (piso === 14) {
      return {
        piso,
        cells: padRow(['1422', '1421', '1420', '1419', '1418']),
      };
    }
    return {
      piso,
      cells: padRow([
        String(base + 23),
        String(base + 22),
        String(base + 20),
        String(base + 19),
        String(base + 18),
      ]),
    };
  });
}

export const FLOOR_PLAN_SECTIONS: FloorPlanSection[] = [
  // ===================== CASTILLA =====================
  {
    id: 'lateral-b',
    hotelId: 'castilla',
    shortLabel: 'Lateral B',
    edificio: 'Lateral B',
    title: 'Lateral "B" · Vista Alberca Castilla',
    footnote: 'E = Escaleras · Nivel playa a la derecha',
    showFloorLabels: true,
    wings: [
      {
        id: 'lb-alberca-castilla',
        title: 'Vista Alberca Castilla',
        subtitle: 'Nivel playa →',
        columns: 18,
        rows: [
          {
            piso: 4,
            cells: padRow([
              '4047', '4048', '4049', '4050', '4051', '4052', '4053', '4054', '4055', '4056', '4057',
              'E',
              '4058', '4059', '4060', '4061', '4062', '4063',
            ]),
          },
          {
            piso: 3,
            cells: padRow([
              '3047', '3048', '3049', '3050', '3051', '3052', '3053', '3054', '3055', '3056', '3057',
              'E',
              '3058', '3059', '3060', '3061', '3062', '3063',
            ]),
          },
          {
            piso: 2,
            cells: padRow([
              '2041', '2042', '2043', '2044', '2045', '2046', '2047', '2048', '2049', '2050', '2051',
              'E',
              '2052', '2054', '2055', '2056', '2057', '2053',
            ]),
          },
          {
            piso: 1,
            cells: padRow([
              '1038', '1039', '1040', '1041', '1042', '1043', '1044', '1045', '1046', '1047', '1048',
              'E',
              '1049', '1051', '1052', '1053', '1054', '1050',
            ]),
          },
        ],
      },
    ],
  },
  {
    id: 'lateral-c-castilla',
    hotelId: 'castilla',
    shortLabel: 'Lateral C · Castilla',
    edificio: 'Lateral C',
    title: 'Lateral "C" · Vista Alberca Castilla',
    footnote: 'E = Escaleras · Incluye 2058 y 1055 en el extremo derecho',
    showFloorLabels: true,
    wings: [
      {
        id: 'lc-alberca-castilla',
        title: 'Vista Alberca Castilla',
        columns: 22,
        rows: [
          {
            piso: 4,
            cells: padRow([
              '4095', '4094', '4093', '4092', '4091', '4090', '4089', '4088', '4086', '4084', '4082',
              '4080', '4078', '4076', '4074', '4072', '4071', '4070', '4065', '4064', null, null,
            ]),
          },
          {
            piso: 3,
            cells: padRow([
              '3095', '3094', '3093', '3092', '3091', '3090', '3089', '3088', '3086', '3084', '3082',
              '3080', '3078', '3076', '3074', '3072', '3071', '3070', '3065', '3064', null, null,
            ]),
          },
          {
            piso: 2,
            cells: padRow([
              '2088', '2087', '2086', '2085', '2084', '2081', '2082', '2080', '2078', '2076', '2074',
              '2072', '2070', '2068', '2066', '2065', '2064', 'E', 'E', '2060', '2059', '2058',
            ]),
          },
          {
            piso: 1,
            cells: padRow([
              '1085', '1084', '1083', 'E', '1082', '1081', '1080', '1078', '1076', '1074', '1072',
              '1070', '1068', '1066', '1064', '1063', '1062', 'E', 'E', '1057', '1056', '1055',
            ]),
          },
        ],
      },
    ],
  },
  {
    id: 'torre-castilla',
    hotelId: 'castilla',
    shortLabel: 'Torre Castilla',
    edificio: 'Torre Castilla',
    title: 'Torre Castilla · Vista Alberca Castilla',
    showFloorLabels: true,
    wings: [
      {
        id: 'tc-alberca-castilla',
        title: 'Vista Alberca Castilla',
        columns: 16,
        rows: buildTorreCastillaRows(),
      },
    ],
  },
  {
    id: 'lateral-c-playa',
    hotelId: 'castilla',
    shortLabel: 'Lateral C · Playa',
    edificio: 'Lateral C',
    title: 'Lateral "C" · Nivel Playa',
    showFloorLabels: true,
    wings: [
      {
        id: 'lc-nivel-playa',
        title: 'Nivel Playa',
        columns: 7,
        rows: [
          { piso: 4, cells: padRow([null, null, null, null, '4098', '4097', '4096']) },
          { piso: 3, cells: padRow(['3102', '3101', '3100', '3099', '3098', '3097', '3096']) },
          { piso: 2, cells: padRow(['2095', '2094', '2093', '2092', '2091', '2090', '2089']) },
          { piso: 1, cells: padRow(['1092', '1091', '1090', '1089', '1088', '1087', '1086']) },
        ],
      },
    ],
  },

  // ===================== EL MORO =====================
  {
    id: 'lateral-c-moro',
    hotelId: 'moro',
    shortLabel: 'Lateral C · Moro',
    edificio: 'Lateral C',
    title: 'Lateral "C" (Castilla) · Vista Alberca Moro',
    footnote: 'E = Escaleras',
    showFloorLabels: true,
    wings: [
      {
        id: 'lc-alberca-moro',
        title: 'Vista Alberca Moro',
        columns: 11,
        rows: [
          {
            piso: 4,
            cells: padRow([
              '4073', '4075', '4077', '4079', '4081', '4083', '4085', '4087', 'E', '4100', '4099',
            ]),
          },
          {
            piso: 3,
            cells: padRow([
              '3073', '3075', '3077', '3079', '3081', '3083', '3085', '3087', 'E', '3104', '3103',
            ]),
          },
          {
            piso: 2,
            cells: padRow([
              '2067', '2069', '2071', '2073', '2075', '2077', '2079', '2083', 'E', '2097', '2096',
            ]),
          },
          {
            piso: 1,
            cells: padRow([
              '1065', '1067', '1069', '1071', '1073', '1075', '1077', '1079', 'E', '1094', '1093',
            ]),
          },
        ],
      },
    ],
  },
  {
    id: 'ampliacion-castilla',
    hotelId: 'moro',
    shortLabel: 'Ampliación Castilla',
    edificio: 'Ampliación Castilla',
    title: 'Ampliación Castilla · Vista Alberca Moro',
    footnote: 'E = Escaleras',
    showFloorLabels: true,
    wings: [
      {
        id: 'ac-alberca-moro',
        title: 'Vista Alberca El Moro',
        columns: 16,
        rows: buildAmpliacionCastillaRows(),
      },
    ],
  },
  {
    id: 'torre-el-moro-moro',
    hotelId: 'moro',
    shortLabel: 'Torre Moro · Moro',
    edificio: 'Torre El Moro',
    title: 'Torre El Moro · Vista Alberca Moro',
    showFloorLabels: true,
    wings: [
      {
        id: 'tm-moro',
        title: 'Vista Alberca Moro',
        columns: 5,
        rows: buildTorreMoroAlbercaMoroRows(),
      },
    ],
  },
  {
    id: 'torre-el-moro-concha',
    hotelId: 'moro',
    shortLabel: 'Torre Moro · Concha',
    edificio: 'Torre El Moro',
    title: 'Torre El Moro · Vista La Concha',
    showFloorLabels: true,
    wings: [
      {
        id: 'tm-concha',
        title: 'Vista La Concha',
        columns: 2,
        rows: buildTorreMoroConchaRows(),
      },
    ],
  },
  {
    id: 'torre-el-moro-gruta',
    hotelId: 'moro',
    shortLabel: 'Torre Moro · Gruta',
    edificio: 'Torre El Moro',
    title: 'Torre El Moro · Vista Alberca La Gruta',
    showFloorLabels: true,
    wings: [
      {
        id: 'tm-gruta',
        title: 'Vista Alberca La Gruta',
        columns: 6,
        rows: buildTorreMoroGrutaRows(),
      },
    ],
  },
  {
    id: 'ampliacion-moro',
    hotelId: 'moro',
    shortLabel: 'Ampliación Moro',
    edificio: 'Ampliación Moro',
    title: 'Ampliación Moro · Vista Alberca La Gruta',
    showFloorLabels: true,
    wings: [
      {
        id: 'am-gruta',
        title: 'Vista Alberca La Gruta',
        columns: 8,
        rows: buildAmpliacionMoroRows(),
      },
    ],
  },
];

export function findRoomSection(roomNumero: string): FloorPlanSection | null {
  const normalized = formatRoomNumber(roomNumero).toLowerCase();
  for (const section of FLOOR_PLAN_SECTIONS) {
    for (const wing of section.wings) {
      for (const row of wing.rows) {
        if (row.cells.some((c) => c !== null && c !== 'E' && c.toLowerCase() === normalized)) {
          return section;
        }
      }
    }
  }
  return null;
}

export function findRoomSectionId(roomNumero: string): string | null {
  return findRoomSection(roomNumero)?.id ?? null;
}
