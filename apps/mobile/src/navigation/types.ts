import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Login: undefined;
  Main: NavigatorScreenParams<MainTabParamList>;
  Notifications: undefined;
  Account: undefined;
};

export type MainTabParamList = {
  WorkQueueTab: undefined;
  GateTab: NavigatorScreenParams<GateStackParamList> | undefined;
  YardTab: NavigatorScreenParams<YardStackParamList> | undefined;
  LookupTab: NavigatorScreenParams<YardStackParamList> | undefined;
  SurveyTab: NavigatorScreenParams<YardStackParamList> | undefined;
  MonitorTab: undefined;
  RepairTab: NavigatorScreenParams<RepairStackParamList> | undefined;
};

export type WorkQueueStackParamList = {
  WorkQueue: undefined;
};

export type GateStackParamList = {
  GateInScan: { openScanner?: boolean } | undefined;
  GateInForm: {
    visitId: string;
    containerNumber?: string;
  };
  GateInSuccess: {
    visitId: string;
    containerNumber: string;
  };
  GateInBlocked: {
    visitId: string;
    containerNumber: string;
    stage: 'GATE_IN' | 'GATE_PASS' | 'GATE_OUT';
    message: string;
    failures: Array<{ code: string; message: string; overridable: boolean; troubleCaseId: string | null }>;
  };
  GatePassScan: { openScanner?: boolean } | undefined;
  GateOutConfirm: {
    visitId: string;
    qrToken: string;
    gatePassId?: string;
    containerNo?: string;
  };
  DamageEntry: {
    visitId: string;
    containerNumber: string;
    eirType: 'GATE_IN' | 'GATE_OUT';
    eirRecordId?: string;
  };
};

export type YardStackParamList = {
  YardHome: undefined;
  YardOperations: { visitId?: string; containerNo?: string } | undefined;
  SurveyHome: undefined;
  ContainerSearch: undefined;
  ContainerDetail: {
    containerNo?: string;
    visitId?: string;
  };
  YardAssignment: {
    visitId?: string;
    containerNo?: string;
  };
  YardOperationDetail: {
    operationId?: string;
    visitId?: string;
    operationType?: 'MOVEMENT' | 'INSPECTION' | 'BOOKING';
  };
  YardWI: { visitId?: string } | undefined;
  YardWIDetail: { workInstructionId: string; visitId?: string };
};

export type RepairStackParamList = {
  RepairHome: undefined;
  RepairEstimateDetail: { estimateId: string };
};

export type WorkQueueTask = {
  type: 'GATE_IN' | 'YARD_ASSIGN' | 'YARD_OPERATIONS' | 'BILLING' | 'GATE_OUT' | 'HANDOVER_REVIEW';
  entityId: string;
  visitId?: string;
  operationType?: 'MOVEMENT' | 'INSPECTION' | 'BOOKING';
  containerNo?: string;
  urgency: 'OVERDUE' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'NORMAL';
  status?: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  title?: string;
  subtitle?: string;
  timeInfo?: string;
  licensePlate?: string;
};
