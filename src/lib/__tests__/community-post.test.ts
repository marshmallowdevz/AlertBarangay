import { describe, expect, it } from "vitest";
import { describeCommunityPostError, getCommunityFileMediaType, validateCommunityFile } from "@/app/resident-app/src/communityMedia.js";

const file = (name: string, type: string, size = 1024) => ({ name, type, size });

describe("community post files", () => {
  it("accepts GIFs and the other supported photo and video types", () => {
    for (const [name, type] of [
      ["bt_2LH.gif", "image/gif"], ["a.jpg", "image/jpeg"], ["a.png", "image/png"], ["a.webp", "image/webp"],
      ["a.mp4", "video/mp4"], ["a.webm", "video/webm"], ["a.mov", "video/quicktime"],
    ]) {
      expect(validateCommunityFile(file(name, type))).toBe("");
    }
    expect(getCommunityFileMediaType(file("bt_2LH.gif", "image/gif"))).toBe("image");
    // Some Android galleries send no MIME type: fall back to the extension.
    expect(validateCommunityFile(file("bt_2LH.gif", ""))).toBe("");
  });

  it("rejects unsupported, empty and over-40 MB files with a clear message", () => {
    expect(validateCommunityFile(null)).toMatch(/choose a photo or video/i);
    expect(validateCommunityFile(file("doc.pdf", "application/pdf"))).toMatch(/JPEG, PNG, WebP, or GIF/);
    expect(validateCommunityFile(file("big.mp4", "video/mp4", 41 * 1024 * 1024))).toMatch(/40 MB/);
    expect(validateCommunityFile(file("empty.gif", "image/gif", 0))).toMatch(/empty/i);
  });
});

describe("community post errors", () => {
  it("explains a missing storage bucket or columns (database not migrated)", () => {
    expect(describeCommunityPostError({ message: "Bucket not found" })).toMatch(/not set up on the server/);
    expect(describeCommunityPostError({ code: "42703", message: "column community_posts.media_path does not exist" })).toMatch(/not set up on the server/);
  });

  it("explains permission, size and session problems", () => {
    expect(describeCommunityPostError({ message: "new row violates row-level security policy" })).toMatch(/not allowed to post/);
    expect(describeCommunityPostError({ statusCode: "413", message: "The object exceeded the maximum allowed size" })).toMatch(/40 MB/);
    expect(describeCommunityPostError({ message: "invalid JWT" })).toMatch(/session has expired/);
    expect(describeCommunityPostError({ message: "Something odd" })).toBe("Could not share your post: Something odd");
  });
});
