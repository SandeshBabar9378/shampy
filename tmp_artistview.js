const fs = require('fs');
let content = fs.readFileSync('C:/Users/dilip/.gemini/antigravity/scratch/spotify-clone-copy/src/app/(app)/artist/[id]/ArtistView.tsx', 'utf8');

// Replace the function signature
content = content.replace(
  'export function ArtistView({ id, slug }: { id: string; slug?: string }) {',
  'export function ArtistView({ id, slug, isPublicPage }: { id: string; slug?: string; isPublicPage?: boolean }) {'
);

// Replace the fetch line - need to be careful with template literals
const oldFetch = 'fetch(`/api/artist?id=${encodeURIComponent(id ?? "\\"\\"`)}${slug ? `&slug=${encodeURIComponent(slug)}` : "\\"\\""}`';
content = content.replace(oldFetch, // This is getting complicated, let me just rewrite the whole file
);

fs.writeFileSync('C:/Users/dilip/.gemini/antigravity/scratch/spotify-clone-copy/src/app/(app)/artist/[id]/ArtistView.tsx', content, 'utf8');
