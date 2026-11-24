import { useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { PageRefreshButton } from "@/components/layout/page-refresh";

type PageHeaderProps = {
  title: string;
  backTo?: string;
  onBack?: () => void;
  className?: string;
};

export function PageHeader({
  title,
  backTo,
  onBack,
  className,
}: PageHeaderProps) {
  const navigate = useNavigate();

  const handleBack = () => {
    triggerHaptic("light");
    if (onBack) return onBack();
    if (backTo) return navigate(backTo);
    navigate(-1);
  };

  return (
    <header
      className={cn(
        "relative flex h-12 items-center justify-center",
        className,
      )}
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={handleBack}
        aria-label="Kembali"
        className="absolute left-0 size-11 rounded-full border-border bg-card"
      >
        <ChevronLeft className="h-5 w-5" />
      </Button>
      <h1 className="text-base font-bold tracking-tight text-foreground">
        {title}
      </h1>
      <PageRefreshButton className="absolute right-0" />
    </header>
  );
}
