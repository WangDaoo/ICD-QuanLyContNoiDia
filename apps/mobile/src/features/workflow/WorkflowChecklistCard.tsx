import { Text, View } from 'react-native';
import { Card, useFieldStyles } from '../../components/ScreenLayout';
import { StatusBadge } from '../../components/StatusBadge';
import {
  CHECKPOINT_STAGE_LABELS,
  checkpointRows,
  openTroubleCaseCount,
  workflowStageDisplay,
  type VisitWorkflowDto,
} from './workflow-display';

export function WorkflowChecklistCard({ workflow }: { workflow: VisitWorkflowDto }) {
  const styles = useFieldStyles();
  const rows = checkpointRows(workflow);
  const stageBadge = workflowStageDisplay(workflow.workflowStage);
  const openCases = openTroubleCaseCount(workflow);
  return (
    <Card title="Chốt chặn">
      {stageBadge ? <StatusBadge label={`Giai đoạn: ${stageBadge.label}`} variant={stageBadge.variant} /> : null}
      {openCases > 0 ? <StatusBadge label={`${openCases} sự cố đang mở`} variant="danger" /> : null}
      {rows.length ? (
        rows.map((row) => (
          <View key={row.stage} style={{ gap: 4 }}>
            <Text style={styles.value}>{`${CHECKPOINT_STAGE_LABELS[row.stage]} · ${row.label}`}</Text>
            <StatusBadge label={row.statusLabel} variant={row.variant} size="sm" />
          </View>
        ))
      ) : (
        <Text style={styles.muted}>Chưa có kết quả kiểm tra chốt cho container này.</Text>
      )}
      <Text style={styles.muted}>Chỉ xem. Duyệt vượt và kiểm tra lại thực hiện trên web tại Cổng sự cố.</Text>
    </Card>
  );
}
