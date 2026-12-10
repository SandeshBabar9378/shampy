const fs = require('fs');
let content = fs.readFileSync('C:/Users/dilip/.gemini/antigravity/scratch/spotify-clone-copy/src/app/(app)/artist/[id]/ArtistView.tsx', 'utf8');

// Replace the fetch line
const oldLine = "fetch(`/api/artist?id=${encodeURIComponent(id)}`)";
const newLine = `fetch(\`/api/artist?id=${encodeURIComponent(id ?? "")}${encodeURIComponent(slug ?? "") ? `&slug=${encodeURIComponent(slug)}` : ""}\`)`;

if (content.includes(oldLine)) {
  content = content.replace(oldLine, newLine);
  console.log('Fetch line fixed');
} else {
  console.log('Old line not found, checking content...');
  // Show what's around line 91
  const lines = content.split('\n');
  for (let i = 88; i < 95; i++) {
    console.log(`${i}: ${lines[i]}`);
  }
}

fs.writeFileSync('C:/Users/dilip/.gemini/antigravity/scratch/spotify-clone-copy/src/app/(app)/artist/[id]/ArtistView.tsx', content, 'utf8');
