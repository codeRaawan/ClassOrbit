import fs from "fs";
import path from "path";

// Create 256x256 PNG if needed, or embed 256x256 PNG in .ico
// First let's check size of public/icon.png
const pngPath = path.resolve("public/icon.png");
const pngData = fs.readFileSync(pngPath);

// Windows Vista+ ICO supports embedded PNG directly.
// Width and Height in ICO directory entry: 0 means 256px
// For 512x512 PNG, electron-builder can also use public/icon.png directly!
// But if .ico is required with 256x256:
const icoHeader = Buffer.alloc(6 + 16);
// Header
icoHeader.writeUInt16LE(0, 0); // Reserved
icoHeader.writeUInt16LE(1, 2); // Type 1 = ICO
icoHeader.writeUInt16LE(1, 4); // Count = 1

// Directory Entry (16 bytes)
icoHeader.writeUInt8(0, 6); // Width: 0 means 256
icoHeader.writeUInt8(0, 7); // Height: 0 means 256
icoHeader.writeUInt8(0, 8); // Colors: 0
icoHeader.writeUInt8(0, 9); // Reserved: 0
icoHeader.writeUInt16LE(1, 10); // Color planes: 1
icoHeader.writeUInt16LE(32, 12); // Bits per pixel: 32
icoHeader.writeUInt32LE(pngData.length, 14); // Size of image data
icoHeader.writeUInt32LE(22, 18); // Offset of image data (6 + 16 = 22)

const icoData = Buffer.concat([icoHeader, pngData]);
fs.writeFileSync("public/icon.ico", icoData);
fs.writeFileSync("public/favicon.ico", icoData);
console.log("Successfully created public/icon.ico and public/favicon.ico with embedded PNG data.");
