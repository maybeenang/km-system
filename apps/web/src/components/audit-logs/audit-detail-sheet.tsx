import type { AuditLogItem } from "@/services/audit-log-service";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { SurfaceCard } from "@/components/ui/surface-card";
import { InfoRow } from "@/components/ui/info-row";

type AuditDetailSheetProps = {
  log: AuditLogItem | null;
  onClose: () => void;
};

function formatPayload(raw: string | null): string | null {
  if (!raw) return null;
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function AuditDetailSheet({ log, onClose }: AuditDetailSheetProps) {
  const formattedPayload = formatPayload(log?.payload ?? null);

  return (
    <BottomSheet
      open={Boolean(log)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={log ? `${log.action} · ${log.entity}` : "Detail Audit Log"}
      description={log ? `Log #${log.id}` : undefined}
    >
      {log && (
        <div className="space-y-4 pt-2">
          <SurfaceCard className="bg-muted/60 p-4 space-y-2.5">
            <InfoRow label="Aksi" value={log.action} />
            <InfoRow label="Entitas" value={log.entity} />
            <InfoRow
              label="ID Entitas"
              value={log.entityId !== null ? `#${log.entityId}` : "-"}
            />
            <InfoRow label="Oleh" value={log.userName ?? "Sistem"} />
            <InfoRow label="Waktu" value={log.createdAt} />
          </SurfaceCard>

          {formattedPayload && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-muted-foreground">
                Payload
              </p>
              <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs text-foreground">
                {formattedPayload}
              </pre>
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
