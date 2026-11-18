import type { EmployeeLocation } from "@bengkel/shared";
import { ExternalLink } from "lucide-react";
import { useLocationHistory } from "@/hooks/use-locations";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { formatDateTime, formatJakartaDate } from "@/lib/format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SurfaceCard } from "@/components/ui/surface-card";
import {
  isValidLocationPoint,
  LocationMap,
} from "@/components/locations/location-map";

export function LocationHistorySheet({
  employee,
  onClose,
}: {
  employee: EmployeeLocation | null;
  onClose: () => void;
}) {
  const { params, setFilters } = useUrlFilters();
  const requestedDate = params.get("locationDate") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
    ? requestedDate
    : formatJakartaDate(new Date());
  const history = useLocationHistory(
    employee?.userId,
    date,
    employee?.branchId,
  );
  const points = history.data?.pages.flatMap((page) => page.data) ?? [];
  const mapPoints = [...points]
    .reverse()
    .filter(isValidLocationPoint)
    .map((point) => ({
      ...point,
      label: `${formatDateTime(point.recordedAt)} WIB`,
    }));
  const last = points.find(isValidLocationPoint);

  return (
    <BottomSheet
      open={Boolean(employee)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={employee?.userName ?? "Riwayat lokasi"}
      description="Riwayat titik lokasi karyawan"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="location-history-date">Tanggal</Label>
          <Input
            id="location-history-date"
            type="date"
            value={date}
            max={formatJakartaDate(new Date())}
            onChange={(event) =>
              setFilters({ locationDate: event.target.value || undefined })
            }
          />
        </div>
        {history.isLoading ? (
          <p className="text-sm text-muted-foreground">
            Memuat riwayat lokasi...
          </p>
        ) : history.isError ? (
          <Alert variant="destructive">
            <AlertDescription>Gagal memuat riwayat lokasi.</AlertDescription>
          </Alert>
        ) : points.length === 0 ? (
          <SurfaceCard className="p-4 text-sm text-muted-foreground">
            Tidak ada titik lokasi pada tanggal ini.
          </SurfaceCard>
        ) : (
          <>
            {mapPoints.length > 0 && (
              <LocationMap points={mapPoints} showRoute />
            )}
            <p className="text-xs text-muted-foreground">
              Garis menghubungkan titik yang tercatat, bukan rute perjalanan
              yang pasti.{" "}
              {history.hasNextPage
                ? "Muat titik sebelumnya untuk memperluas riwayat."
                : ""}
            </p>
            <SurfaceCard className="divide-y divide-border px-4">
              {points.map((point) => (
                <div
                  key={point.id}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <span className="font-semibold">
                    {formatDateTime(point.recordedAt)} WIB
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {Number(point.lat).toFixed(5)},{" "}
                    {Number(point.lng).toFixed(5)}
                  </span>
                </div>
              ))}
            </SurfaceCard>
            {history.hasNextPage && (
              <Button
                type="button"
                variant="outline"
                disabled={history.isFetchingNextPage}
                onClick={() => history.fetchNextPage()}
              >
                {history.isFetchingNextPage
                  ? "Memuat..."
                  : "Muat titik sebelumnya"}
              </Button>
            )}
            {last && (
              <Button
                variant="outline"
                render={
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(last.lat)}&mlon=${encodeURIComponent(last.lng)}#map=17/${encodeURIComponent(last.lat)}/${encodeURIComponent(last.lng)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                }
              >
                <ExternalLink data-icon="inline-start" /> Buka titik terakhir di
                peta
              </Button>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
