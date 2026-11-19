import type { BranchMember } from "@bengkel/shared";
import { getInitials } from "@/lib/format";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SurfaceCard } from "@/components/ui/surface-card";

export function AssigneeInput({
  members,
  value,
  onChange,
  onBlur,
  disabled,
  invalid,
  emptyMessage = "Tidak ada karyawan yang tersedia di cabang ini.",
}: {
  members: BranchMember[];
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  invalid?: boolean;
  emptyMessage?: string;
}) {
  if (!members.length)
    return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;
  return (
    <SurfaceCard className="px-4">
      <RadioGroup
        aria-label="Tugaskan ke"
        aria-invalid={invalid}
        value={value}
        onValueChange={(next) => onChange(String(next))}
        onBlur={onBlur}
        disabled={disabled}
        className="gap-0 divide-y divide-border"
      >
        {members.map((member) => (
          <label
            key={member.id}
            className="flex cursor-pointer items-center gap-3 py-3.5"
          >
            <RadioGroupItem value={String(member.id)} />
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold"
            >
              {getInitials(member.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">
                {member.name}
              </span>
              <span className="block text-xs text-muted-foreground">
                {member.isCheckedIn ? "Sudah check-in" : "Belum check-in"}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </SurfaceCard>
  );
}
