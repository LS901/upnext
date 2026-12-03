import { expect, test } from "vitest";
import { parsePlaylistLink, parseVideoLink, youtubeThumbnailUrl, youtubeWatchUrl } from "./ids";

const ID = "Ab3_de-Fg9h";

test.each([
  `https://www.youtube.com/watch?v=${ID}`,
  `https://youtube.com/watch?v=${ID}&t=42s`,
  `https://m.youtube.com/watch?feature=share&v=${ID}`,
  `https://music.youtube.com/watch?v=${ID}&list=PLx`,
  `https://youtu.be/${ID}`,
  `https://youtu.be/${ID}?si=abc`,
  `https://www.youtube.com/shorts/${ID}`,
  `https://www.youtube.com/live/${ID}?feature=share`,
  `youtube.com/watch?v=${ID}`,
  `  https://youtu.be/${ID}  `,
])("reads the video id from %s", (link) => {
  expect(parseVideoLink(link)).toBe(ID);
});

test.each([
  "Invented Channel Let's Play",
  "https://www.youtube.com/watch?v=short",
  "https://www.youtube.com/@somechannel",
  `https://example.com/watch?v=${ID}`,
  `https://youtube.com.example.com/watch?v=${ID}`,
  `https://www.youtube.com/playlist?list=PLabc`,
  `javascript:alert(1)//youtu.be/${ID}`,
  "",
])("is not a video link: %s", (text) => {
  expect(parseVideoLink(text)).toBeNull();
});

test.each([
  ["https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG", "PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG"],
  ["https://youtube.com/playlist?list=PLabc_-123&si=xyz", "PLabc_-123"],
  [`https://www.youtube.com/watch?v=${ID}&list=PLabc_-123&index=2`, "PLabc_-123"],
  ["PLabc_-123", "PLabc_-123"],
])("reads the playlist id from %s", (link, id) => {
  expect(parsePlaylistLink(link)).toEqual({ ok: true, playlistId: id });
});

test.each(["https://www.youtube.com/playlist?list=WL", "WL", "https://www.youtube.com/playlist?list=LL", "HL"])(
  "refuses Watch Later, Liked and History (%s): YouTube doesn't let apps read them",
  (link) => {
    expect(parsePlaylistLink(link)).toEqual({ ok: false, reason: "watch-later" });
  },
);

test.each(["", "not a playlist link at all", "https://example.com/playlist?list=PLabc", "PL<script>"])(
  "refuses %j",
  (link) => {
    expect(parsePlaylistLink(link)).toEqual({ ok: false, reason: "invalid" });
  },
);

test("thumbnail and watch links are built only from a well-formed video id", () => {
  expect(youtubeThumbnailUrl(ID)).toBe(`https://i.ytimg.com/vi/${ID}/mqdefault.jpg`);
  expect(youtubeWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`);
  for (const bad of [null, "", "../../evil", "https://evil.example/x.jpg", "Ab3_de-Fg9hX"]) {
    expect(youtubeThumbnailUrl(bad)).toBeNull();
    expect(youtubeWatchUrl(bad)).toBeNull();
  }
});
