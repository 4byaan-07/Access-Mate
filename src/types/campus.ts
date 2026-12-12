export type InstitutionStatus = 'active_pilot' | 'draft_unconfigured';

export interface Institution {
  id: string;
  name: string;
  shortName: string;
  location: string;
  city: string;
  country: string;
  status: InstitutionStatus;
  isDefault: boolean;
  mapViewBox: { width: number; height: number };
  timezone: string;
  emergencyPhone: string;
  facilitationPhone: string;
  website: string;
  notes: string;
  createdAt: string;
}

export type BuildingCategory =
  | 'academic'
  | 'administration'
  | 'student_services'
  | 'gate'
  | 'amenity';

export type BuildingImageKey = 'courtyard' | 'library' | 'gate' | null;

export interface AccessibilityFeatures {
  wheelchairRamp: boolean;
  rampGrade: string;
  elevator: boolean;
  accessibleRestroom: boolean;
  tactilePaving: boolean;
  brailleSignage: boolean;
  accessibleParking: boolean;
  audioGuidance: boolean;
  notes: string;
}

export interface Building {
  id: string;
  institution_id: string;
  code: string;
  name: string;
  shortLabel: string;
  category: BuildingCategory;
  description: string;
  floors: number;
  hours: string;
  contactExt: string;
  departments: string[];
  services: string[];
  nodeId: string;
  mapX: number;
  mapY: number;
  footprintW: number;
  footprintH: number;
  isGate?: boolean;
  gateNumber?: number;
  vehicleEntryAllowed?: boolean;
  imageKey: BuildingImageKey;
  accessibility: AccessibilityFeatures;
}

export type NavNodeKind = 'building' | 'junction' | 'gate' | 'shuttle' | 'ramp' | 'stairs';

export interface NavNode {
  id: string;
  institution_id: string;
  label: string;
  x: number;
  y: number;
  kind: NavNodeKind;
}

export interface NavEdge {
  id: string;
  institution_id: string;
  from: string;
  to: string;
  distanceMeters: number;
  wheelchairAccessible: boolean;
  hasStairs: boolean;
  hasTactilePaving: boolean;
  isShaded: boolean;
  surface: string;
  instructionHint: string;
}

export type RoutingMode = 'wheelchair' | 'standard' | 'visual' | 'shaded';

export interface RouteStep {
  index: number;
  fromNodeId: string;
  toNodeId: string;
  edgeId: string;
  direction: 'start' | 'straight' | 'left' | 'right' | 'arrive';
  instruction: string;
  distanceMeters: number;
  surface: string;
  accessibilityCue: string;
  hasStairs: boolean;
  hasTactilePaving: boolean;
  isShaded: boolean;
}

export interface ComputedRoute {
  reachable: boolean;
  mode: RoutingMode;
  fromNodeId: string;
  toNodeId: string;
  nodeIds: string[];
  edgeIds: string[];
  totalDistanceMeters: number;
  estimatedMinutes: number;
  isStepFree: boolean;
  tactileCoveragePercent: number;
  shadedCoveragePercent: number;
  steps: RouteStep[];
  warnings: string[];
  reason?: string;
}

export type TransportKind = 'internal_shuttle' | 'city_point' | 'metro_connector';
export type TransportStatus = 'operating' | 'limited' | 'suspended';

export interface TransportRoute {
  id: string;
  institution_id: string;
  code: string;
  name: string;
  kind: TransportKind;
  stops: string[];
  boardingBuildingId: string;
  boardingLabel: string;
  frequency: string;
  hours: string;
  wheelchairLift: boolean;
  accessibilityNote: string;
  status: TransportStatus;
}

export type ReportSeverity = 'low' | 'medium' | 'high';
export type ReportStatus = 'open' | 'in_progress' | 'resolved' | 'dismissed';
export type ReportCategory =
  | 'Blocked Ramp'
  | 'Elevator Outage'
  | 'Uneven Surface'
  | 'Missing Signage'
  | 'Poor Lighting'
  | 'Accessible Restroom'
  | 'Other';

export interface AccessibilityReport {
  id: string;
  institution_id: string;
  buildingId: string | null;
  edgeId: string | null;
  locationLabel: string;
  category: ReportCategory;
  severity: ReportSeverity;
  blocksStepFree: boolean;
  description: string;
  reporterRole: 'Student' | 'Visitor' | 'Faculty' | 'Staff';
  status: ReportStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export type DocumentType = 'cnic' | 'passport';
export type ArrivalMode = 'pedestrian' | 'vehicle';
export type GateEntryStatus = 'checked_in' | 'checked_out';

export interface GateEntryPublic {
  id: string;
  institution_id: string;
  passCode: string;
  gateId: string;
  gateName: string;
  visitorName: string;
  documentType: DocumentType;
  documentMasked: string;
  documentLast4: string;
  phone: string;
  purpose: string;
  purposeNotes: string;
  destinationBuildingId: string;
  destinationName: string;
  hostName: string;
  arrivalMode: ArrivalMode;
  vehicleType: string;
  vehiclePlate: string;
  vehicleColor: string;
  hasIdPhoto: boolean;
  status: GateEntryStatus;
  entryTime: string;
  exitTime: string | null;
  checkedOutBy: string | null;
  lastRevealedAt: string | null;
  watchlistMatch?: {
    matchedOn: WatchlistMatchType;
    severity: WatchlistSeverity;
    reason: string;
  } | null;
  isOverdue?: boolean;
  repeatVisitCount?: number;
}

export interface GatePassReceipt {
  entry: GateEntryPublic;
  receiptToken: string;
  institutionName: string;
  institutionLocation: string;
}

export interface PublicCampusPayload {
  institution: Institution;
  buildings: Building[];
  nodes: NavNode[];
  edges: NavEdge[];
  transport: TransportRoute[];
  reports: AccessibilityReport[];
  blockedEdgeIds: string[];
}

export type StaffRole = 'Campus Administrator' | 'Gate Operator';

export interface AdminUser {
  id?: string;
  name: string;
  email: string;
  role: StaffRole;
}

export interface StaffAccountPublic {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  active: boolean;
  createdAt: string;
}

export interface AuthStatusPayload {
  needsSetup: boolean;
  usesEnvOverride: boolean;
  adminEmailHint: string | null;
}

export type EscortAssistanceType = 'wheelchair_shuttle' | 'visual_guide' | 'medical_priority';
export type EscortStatus = 'pending' | 'dispatched' | 'completed' | 'cancelled';

export interface EscortRequest {
  id: string;
  institution_id: string;
  ticketCode: string;
  requesterName: string;
  phone: string;
  pickupBuildingId: string;
  pickupLabel: string;
  destinationBuildingId: string;
  destinationName: string;
  assistanceType: EscortAssistanceType;
  notes: string;
  status: EscortStatus;
  assignedUnit: string;
  staffNote: string;
  createdAt: string;
  updatedAt: string;
}

export type WatchlistMatchType = 'plate' | 'document';
export type WatchlistSeverity = 'advisory' | 'restrict';

export interface WatchlistRulePublic {
  id: string;
  institution_id: string;
  matchType: WatchlistMatchType;
  patternDisplay: string;
  severity: WatchlistSeverity;
  reason: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
}

export interface DashboardOverviewPayload {
  institutionId: string;
  visitorsOnCampus: number;
  vehiclesOnCampus: number;
  entriesToday: number;
  pedestriansToday: number;
  vehiclesToday: number;
  totalBuildings: number;
  stepFreeBuildings: number;
  elevatorBuildings: number;
  openReports: number;
  highSeverityReports: number;
  activeShuttles: number;
  pendingEscorts: number;
  activeWatchlistAlerts: number;
  overdueVisitors: number;
  dailyTraffic: Array<{ label: string; dateKey: string; pedestrian: number; vehicle: number }>;
  gateBreakdown: Array<{
    gateId: string;
    code: string;
    gateName: string;
    insideCount: number;
    insideVehicles: number;
    totalEntries: number;
  }>;
  collectionCounts: {
    buildings: number;
    navNodes: number;
    navEdges: number;
    gates: number;
    transportRoutes: number;
    reports: number;
    gateEntries: number;
  };
  recentEntries: GateEntryPublic[];
  openReportsList: AccessibilityReport[];
  openEscortList: EscortRequest[];
}

export interface AssistantResponsePayload {
  answer: string;
  recommendedBuildingIds: string[];
  suggestedMode: RoutingMode | null;
  suggestedOriginId: string | null;
}

export type AppLanguage = 'en' | 'ur';
export type AppView = 'navigate' | 'directory' | 'transport' | 'gate-pass' | 'dashboard';
export type DashboardTab =
  | 'overview'
  | 'gate-register'
  | 'escorts'
  | 'watchlist'
  | 'buildings'
  | 'reports'
  | 'transport'
  | 'staff'
  | 'institutions';
