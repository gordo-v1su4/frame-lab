import { fingerprint, inspectLocalVideos } from "./local-media";
import type { Clip } from "./adapters";

interface Asset { path: string; name: string; size: number; sha256: string }
interface Catalog { id: string; song: Asset; clips: Asset[] }

export function validateCatalog(data: Catalog, songHash: string) {
  if (data.id !== "redline-complete-v1" || data.song.sha256 !== songHash ||
      data.song.path !== "/demo-media/" + songHash + ".mp3" ||
      !Array.isArray(data.clips) || data.clips.length !== 10 ||
      new Set(data.clips.map(c => c.sha256)).size !== 10 ||
      data.clips.some(c => !/^[a-f0-9]{64}$/.test(c.sha256) ||
        c.path !== "/demo-media/" + c.sha256 + ".mp4" || !(c.size > 0))) {
    throw new Error("Redline catalog changed. Check the public project before replaying.");
  }
  return data;
}

export async function publicProject(songHash: string): Promise<Catalog> {
  const response = await fetch("/demo-media/manifest.json", { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw Error("Redline is temporarily unavailable. Retry Play or choose local files.");
  return validateCatalog(await response.json(), songHash);
}

export async function publicClips(data: Catalog, count: number, signal: AbortSignal,
  progress: (n: number) => void): Promise<Clip[]> {
  const selected = data.clips.slice(0, count);
  const files: File[] = [];
  let complete = 0;
  for (let i = 0; i < count; i += 3) {
    const group = await Promise.all(selected.slice(i, i + 3).map(async asset => {
      const response = await fetch(asset.path, { signal });
      if (!response.ok) throw Error("Cannot load " + asset.name + ". Retry Play.");
      const bytes = await response.arrayBuffer();
      if (asset.size !== bytes.byteLength || await fingerprint(bytes) !== asset.sha256)
        throw Error("Redline verification failed for " + asset.name);
      progress(++complete);
      return new File([bytes], asset.name, {type:"video/mp4"});
    }));
    files.push(...group);
  }
  return inspectLocalVideos(files);
}
