import {
  buildYouTubeThumbnailUrl,
  buildYouTubeWatchUrl,
  type UpsertVideoInput,
  type VideoDto
} from "@learntube/shared";
import { isValidObjectId } from "mongoose";
import { AppError } from "../lib/errors";
import { VideoModel, type VideoDocument } from "../models";
import { cascadeDeleteOwnedVideoData } from "./library.service";

export function mapVideoToDto(video: VideoDocument): VideoDto {
  return {
    id: String(video._id),
    ownerId: String(video.ownerId),
    videoId: video.videoId,
    url: video.url,
    title: video.title,
    channelName: video.channelName,
    thumbnailUrl: video.thumbnailUrl,
    isShorts: video.isShorts,
    createdAt: video.createdAt.toISOString(),
    updatedAt: video.updatedAt.toISOString()
  };
}

export async function listUserVideos(ownerId: string): Promise<VideoDto[]> {
  const videos = await VideoModel.find({ ownerId }).sort({ updatedAt: -1 });
  return videos.map(mapVideoToDto);
}

export async function upsertUserVideo(
  ownerId: string,
  input: UpsertVideoInput
): Promise<VideoDto> {
  const canonicalUrl = buildYouTubeWatchUrl(input.videoId);
  const thumbnailUrl = input.thumbnailUrl ?? buildYouTubeThumbnailUrl(input.videoId);

  const video = await VideoModel.findOneAndUpdate(
    { ownerId, videoId: input.videoId },
    {
      $set: {
        url: canonicalUrl,
        title: input.title,
        channelName: input.channelName,
        thumbnailUrl,
        isShorts: input.isShorts ?? false,
        lastViewedAt: new Date()
      },
      $setOnInsert: {
        ownerId,
        videoId: input.videoId
      }
    },
    { upsert: true, new: true }
  );

  return mapVideoToDto(video);
}

export async function getOwnedVideoById(ownerId: string, id: string): Promise<VideoDto> {
  if (!isValidObjectId(id)) {
    throw AppError.badRequest("Invalid video record ID");
  }

  const video = await VideoModel.findById(id);
  if (!video) {
    throw AppError.notFound("Video not found");
  }
  if (String(video.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have access to this video");
  }

  return mapVideoToDto(video);
}

export async function deleteOwnedVideoById(
  ownerId: string,
  id: string
): Promise<{ deleted: true; id: string }> {
  if (!isValidObjectId(id)) {
    throw AppError.badRequest("Invalid video record ID");
  }

  const video = await VideoModel.findById(id);
  if (!video) {
    throw AppError.notFound("Video not found");
  }
  if (String(video.ownerId) !== ownerId) {
    throw AppError.forbidden("You do not have permission to delete this video");
  }

  await cascadeDeleteOwnedVideoData(ownerId, video.videoId, String(video._id));
  await video.deleteOne();
  return { deleted: true, id };
}
