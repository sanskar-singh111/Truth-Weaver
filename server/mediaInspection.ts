// The report's note on whether the answering model received the post's or the upload's media.
// It must say the same as the report's "Media given" line, which is read from the same input:
// a model that was sent the media is never described as not having it, and the other way round.

// What media, if any, was attached to the request the answering model received
export type ModelMediaInput = "uploaded_file" | "sampled_frame" | "post_image" | "none";

export interface MediaInspectionNoteInput {
  kind: "video" | "audio file" | "image";
  // The model that answered; null when none did
  answeredBy: string | null | undefined;
  input: ModelMediaInput;
  isUploadedMedia: boolean;
  // Where the video frames sent to the model were cut ("2.5s"), in time order
  frameTimes: string[];
  // How the post's image was changed before it was sent ("scaled down from ..."); null when it was not
  postImageChange: string | null | undefined;
  postImageIsVideoThumbnail: boolean;
  // How many of the post's images the model was sent, and how many the post has (up to the most sent)
  postImagesSent: number;
  postImagesInPost: number;
  // True when the reverse image search ran on the post's first image (found matches or none)
  reverseImageSearched: boolean;
  // Why a YouTube video's speech is not checked, for the thumbnail's note
  youTubeSpeechNote: string;
}

/** The note under the report's "did the model receive the media" heading */
export function mediaInspectionNote(i: MediaInspectionNoteInput): string {
  const who = i.answeredBy;
  if (!who) return `No model answered, so the ${i.kind} was not analyzed.`;
  let note: string;
  if (i.input === "uploaded_file") {
    note = `${who} received the uploaded ${i.kind}. Anything it says about the ${i.kind} is a model assessment, not a forensic measurement.`;
  } else if (i.input === "sampled_frame") {
    const times = i.frameTimes;
    note =
      times.length > 1
        ? `${who} received ${times.length} still frames sampled from the video, at ${times.join(", ")}, not the full video or its audio. Anything it says about the video is a model assessment of those frames, not a forensic measurement.`
        : `${who} received one still frame sampled from the video${times.length === 1 ? `, at ${times[0]}` : ""}, not the full video or its audio. Anything it says about the video is a model assessment of that frame, not a forensic measurement.`;
  } else if (i.input === "post_image" && i.postImageIsVideoThumbnail) {
    note = `${who} received the video's public thumbnail${i.postImageChange ? `, ${i.postImageChange}` : ""}, not the video or its audio. ${i.youTubeSpeechNote} Anything it says about the thumbnail is a model assessment, not a forensic measurement.`;
  } else if (i.input === "post_image") {
    const sent = Math.max(1, i.postImagesSent);
    note =
      sent > 1
        ? `${who} received the post's first ${sent} images${i.postImageChange ? ` (the first ${i.postImageChange})` : ""}. Anything it says about the images is a model assessment, not a forensic measurement.`
        : `${who} received the post's first image${i.postImageChange ? `, ${i.postImageChange}` : ""}. Anything it says about the image is a model assessment, not a forensic measurement.`;
  } else if (i.isUploadedMedia) {
    note = `${who} was not sent the uploaded ${i.kind} and did not analyze it. The verdict is based on text only.`;
  } else {
    note = `${who} was not sent the ${i.kind} from the linked post and did not analyze it. The verdict is based on the post text and any search results.`;
  }
  // Sightengine and Lens check the first image only, to save their quotas
  if (i.postImagesInPost > 1) {
    note += ` The automated detector${i.reverseImageSearched ? " and the reverse image search" : ""} checked the post's first image only, not its other ${i.postImagesInPost - 1}.`;
  }
  return note;
}
