import { describe, expect, it } from "vitest";
import { downloadEvents } from "../release-downloads.mjs";

describe("downloadEvents", () => {
  it("conta só instaladores de releases publicadas, sem dado pessoal", () => {
    const events = downloadEvents(
      [
        {
          tag_name: "v0.2.0",
          prerelease: false,
          draft: false,
          author: { login: "alguem" },
          assets: [
            { name: "Tavern-0.2.0-win-x64.exe", download_count: 42, uploader: { login: "alguem" } },
            { name: "latest.yml", download_count: 900 },
            { name: "Tavern-0.2.0-linux-x86_64.AppImage", download_count: 7 },
          ],
        },
        { tag_name: "v0.3.0", draft: true, assets: [{ name: "Tavern-0.3.0-win-x64.exe", download_count: 1 }] },
      ],
      new Date("2026-11-30T12:00:00Z"),
    );
    expect(events.map((e) => [e.properties.asset, e.properties.downloads])).toEqual([
      ["Tavern-0.2.0-win-x64.exe", 42],
      ["Tavern-0.2.0-linux-x86_64.AppImage", 7],
    ]);
    expect(events[0]).toMatchObject({
      event: "github_release_downloads",
      distinct_id: "github-releases",
      properties: { version: "0.2.0", prerelease: false, day: "2026-11-30", $process_person_profile: false },
    });
    expect(JSON.stringify(events)).not.toContain("alguem");
  });
});
