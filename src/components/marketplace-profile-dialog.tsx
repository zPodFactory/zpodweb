import { useCallback, useRef, useState } from "react";
import { Link } from "react-router";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Markdown } from "@/components/markdown";
import { ProfileTopology } from "@/components/profile-topology";
import { ProfileFootprint } from "@/components/profile-footprint";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Library,
  Loader2,
  PackagePlus,
  Upload,
} from "lucide-react";
import {
  freeProfileName,
  footprint,
  normalizeCatalogUrl,
  profileReadiness,
  READINESS_CLASSES,
  READINESS_LABELS,
  type CatalogProfile,
  type ComponentReadiness,
} from "@/lib/marketplace";
import { cn } from "@/lib/utils";
import type { ComponentFull, Profile } from "@/types";

interface MarketplaceProfileDialogProps {
  profile: CatalogProfile | null;
  catalogUrl: string;
  categoryTitle: string;
  components: ComponentFull[];
  existingProfiles: Profile[];
  isSuperadmin: boolean;
  onOpenChange: (open: boolean) => void;
  /** Enable these components (the download starts in the factory) */
  onEnable: (components: ComponentFull[]) => Promise<void>;
  onUpload: () => void;
  /** Create the profile; resolves when zpodapi accepted it */
  onImport: (name: string, profile: CatalogProfile) => Promise<boolean>;
  /** A tag clicked: close the profile and show the gallery of that tag */
  onTag: (tag: string) => void;
}

/** One line per component: its uid and where it stands; what to do about it is on hover */
function ReadinessRow({ r }: { r: ComponentReadiness }) {
  return (
    <div className="space-y-1 py-1.5" data-hint={r.detail || undefined}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-xs">{r.uid}</span>
        <Badge
          variant="outline"
          className={cn(
            "shrink-0 gap-1 text-[11px]",
            READINESS_CLASSES[r.kind],
          )}
        >
          {r.kind === "active" && <CheckCircle2 className="h-3 w-3" />}
          {r.kind === "downloading" && (
            <Loader2 className="h-3 w-3 animate-spin" />
          )}
          {r.kind === "downloading" && r.percent != null
            ? `${r.percent}%`
            : READINESS_LABELS[r.kind]}
        </Badge>
      </div>
      {r.kind === "downloading" && r.percent != null && (
        <div className="h-1 overflow-hidden rounded-full bg-[#89b4fa]/20">
          <div
            className="h-full rounded-full bg-[#89b4fa] transition-[width] duration-500"
            style={{ width: `${r.percent}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function MarketplaceProfileDialog({
  profile,
  catalogUrl,
  categoryTitle,
  components,
  existingProfiles,
  isSuperadmin,
  onOpenChange,
  onEnable,
  onUpload,
  onImport,
  onTag,
}: MarketplaceProfileDialogProps) {
  const [name, setName] = useState("");
  const [enabling, setEnabling] = useState(false);
  const [importing, setImporting] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  // The scrollbar stays hidden: a fade on the bottom edge says there is more below
  const [more, setMore] = useState(false);
  const scrollRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const check = () =>
      setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 8);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener("scroll", check, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, []);

  // A new profile opened: propose its catalog name, or the next free one (state set during render)
  const [shownFor, setShownFor] = useState<string | null>(null);
  const profileName = profile?.name ?? null;
  if (profileName !== shownFor) {
    setShownFor(profileName);
    if (profile) setName(freeProfileName(profile.name, existingProfiles));
  }

  if (!profile) return <Dialog open={false} onOpenChange={onOpenChange} />;

  const readiness = profileReadiness(profile, components);
  const toEnable = readiness.components
    .filter((r) => r.kind === "enable" && r.component)
    .map((r) => r.component!);
  const toRetry = readiness.components
    .filter((r) => r.kind === "failed" && r.component)
    .map((r) => r.component!);
  const needsUpload = readiness.components.some(
    (r) => r.kind === "upload" || r.kind === "failed",
  );
  const missing = readiness.components.some((r) => r.kind === "missing");
  const downloading = readiness.counts.downloading > 0;
  const f = footprint(profile, components);
  const already = existingProfiles.find((p) => p.name === profile.name);

  const trimmed = name.trim();
  const nameTaken = existingProfiles.some((p) => p.name === trimmed);
  const nameError = !trimmed
    ? "Give the profile a name."
    : nameTaken
      ? `A profile named "${trimmed}" already exists.`
      : null;
  const canImport = isSuperadmin && readiness.ready && !nameError && !importing;

  const enable = async (list: ComponentFull[]) => {
    setEnabling(true);
    try {
      await onEnable(list);
    } finally {
      setEnabling(false);
    }
  };

  const doImport = async () => {
    setImporting(true);
    try {
      if (await onImport(trimmed, profile)) onOpenChange(false);
    } finally {
      setImporting(false);
    }
  };

  const blocker = !isSuperadmin
    ? "Only superadmins can enable components and import profiles."
    : readiness.ready
      ? null
      : missing
        ? "Some components are not in this factory's libraries yet."
        : needsUpload
          ? "Upload the components marked above; Import unlocks once every component is active."
          : downloading && toEnable.length === 0
            ? "Downloads in progress: Import unlocks by itself when they finish."
            : "Enable the components above; Import unlocks once their downloads complete.";

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent
        ref={contentRef}
        className="flex max-h-[90vh] max-w-6xl flex-col gap-0 overflow-hidden p-0 focus:outline-none"
        // Radix focuses the first focusable element, the size's hover card: focus the dialog instead
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          contentRef.current?.focus();
        }}
      >
        <div className="relative flex min-h-0 flex-1 flex-col">
          {/* Scrolls without a visible scrollbar: a large profile otherwise gets a bar beside its diagram */}
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div>
              <DialogHeader className="p-5 pb-3 space-y-1.5 text-left">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge
                    variant="outline"
                    className="uppercase tracking-wider text-[10px]"
                  >
                    {categoryTitle}
                  </Badge>
                  <span>by {profile.author}</span>
                  <span>· published {profile.published}</span>
                  {profile.updated && <span>· updated {profile.updated}</span>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                  <DialogTitle className="text-2xl">
                    {profile.title}
                  </DialogTitle>
                  <ProfileFootprint f={f} className="gap-4 text-sm" />
                </div>
                <DialogDescription>{profile.summary}</DialogDescription>
                {profile.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {profile.tags.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onTag(t)}
                        data-hint={`Show the profiles tagged ${t}`}
                        className="rounded-full border px-2 py-px text-[11px] font-mono text-muted-foreground transition-colors hover:border-[#89b4fa]/60 hover:text-[#89b4fa]"
                      >
                        #{t}
                      </button>
                    ))}
                  </div>
                )}
              </DialogHeader>

              <div className="border-y bg-muted/20">
                <ProfileTopology name={profile.name} steps={profile.profile} />
              </div>

              <div className="grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <div className="p-5 min-w-0">
                  <Markdown>{profile.description}</Markdown>
                  <a
                    href={`${normalizeCatalogUrl(catalogUrl)}${profile.path}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {profile.path}
                  </a>
                </div>

                <div className="p-5 border-t md:border-t-0 md:border-l space-y-3 min-w-0">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">
                      Components in this factory
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      {readiness.counts.active}/{readiness.components.length}{" "}
                      active
                    </span>
                  </div>
                  <div className="divide-y">
                    {readiness.components.map((r) => (
                      <ReadinessRow key={r.uid} r={r} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-background to-transparent transition-opacity",
              more ? "opacity-100" : "opacity-0",
            )}
          />
        </div>

        {/* The name and every action stay in view, however long the profile */}
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2 border-t px-5 py-3">
          <div className="min-w-[240px] flex-1 space-y-1">
            <Label
              htmlFor="marketplace-import-name"
              className="text-xs text-muted-foreground"
            >
              Profile name in this factory
            </Label>
            <Input
              id="marketplace-import-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9 max-w-sm font-mono text-sm"
              disabled={!isSuperadmin}
            />
            {nameError && trimmed !== "" ? (
              <p className="text-xs text-[#f38ba8]">{nameError}</p>
            ) : already ? (
              <p className="text-xs text-muted-foreground">
                This factory already has{" "}
                <Link
                  to={`/profiles?profile=${encodeURIComponent(already.name)}`}
                  className="underline"
                >
                  {already.name}
                </Link>
                .
              </p>
            ) : (
              blocker && (
                <p className="text-xs text-muted-foreground">{blocker}</p>
              )
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isSuperadmin && missing && (
              <Button size="sm" variant="ghost" className="gap-1.5" asChild>
                <Link to="/libraries">
                  <Library className="h-3.5 w-3.5" />
                  Libraries
                </Link>
              </Button>
            )}
            {isSuperadmin && toRetry.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5"
                disabled={enabling}
                onClick={() => enable(toRetry)}
              >
                Retry download
              </Button>
            )}
            {isSuperadmin && needsUpload && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={onUpload}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload…
              </Button>
            )}
            {isSuperadmin && toEnable.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={enabling}
                onClick={() => enable(toEnable)}
              >
                {enabling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Enable {toEnable.length} component
                {toEnable.length > 1 ? "s" : ""}
              </Button>
            )}
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!canImport}
              onClick={doImport}
            >
              {importing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PackagePlus className="h-3.5 w-3.5" />
              )}
              Import profile
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
