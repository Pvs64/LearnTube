import type { YouTubeVideoMetadata } from "@learntube/shared";
import { ExternalLink, Tv2, VideoOff } from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { Card, CardContent } from "../../components/ui/card";

interface VideoInfoCardProps {
  video: YouTubeVideoMetadata | null;
  onRefresh: () => void;
}

export function VideoInfoCard({ video, onRefresh }: VideoInfoCardProps): React.JSX.Element {
  if (!video) {
    return (
      <Card className="border-dashed bg-card/60">
        <CardContent className="flex items-center gap-3 p-3">
          <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <VideoOff className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-foreground">No YouTube video detected</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Navigate to a YouTube watch page or Shorts video to start learning.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="shrink-0 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Check tab
          </button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <CardContent className="flex gap-3 p-3">
        <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-md bg-muted">
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            className="h-full w-full object-cover"
          />
          {video.isShorts && (
            <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-semibold uppercase text-white">
              Shorts
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <h2
              className="line-clamp-2 text-xs font-semibold leading-snug text-foreground"
              title={video.title}
            >
              {video.title}
            </h2>
            <a
              href={video.url}
              target="_blank"
              rel="noreferrer"
              title="Open video in new tab"
              className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {video.channelName && (
              <span className="inline-flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                <Tv2 className="h-3 w-3 shrink-0" />
                <span className="truncate max-w-[130px]">{video.channelName}</span>
              </span>
            )}
            <Badge variant="secondary" className="font-mono text-[10px]">
              {video.videoId}
            </Badge>
            <Badge variant="success">Detected</Badge>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
