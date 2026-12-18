import { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  backTo?: string;
  backLabel?: string;
  className?: string;
}

const PageHeader = ({
  title,
  description,
  actions,
  backTo,
  backLabel = "Volver",
  className,
}: PageHeaderProps) => {
  const navigate = useNavigate();

  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4", className)}>
      <div className="min-w-0 space-y-1">
        {backTo && (
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="-ml-1 mb-1 inline-flex min-h-9 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft size={14} /> {backLabel}
          </button>
        )}
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="text-sm text-muted-foreground sm:text-base">{description}</p>}
      </div>
      {actions && (
        // En el celular los botones ocupan todo el ancho para tocarlos fácil
        <div className="flex shrink-0 items-center gap-2 sm:self-start [&>*]:h-11 [&>*]:flex-1 sm:[&>*]:h-10 sm:[&>*]:flex-none">
          {actions}
        </div>
      )}
    </div>
  );
};

export default PageHeader;
