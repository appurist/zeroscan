#!/usr/bin/env bun

import { readdir, stat, readFile } from 'fs/promises';
import { join } from 'path';

const CHUNK_SIZE = 4 * 1024; // 4KB

class FileScanner {
  constructor() {
    this.goodFiles = [];
    this.badFiles = [];
    this.errors = [];
  }

  async scanDirectory(dirPath) {
    try {
      const entries = await readdir(dirPath);
      
      for (const entry of entries) {
        const fullPath = join(dirPath, entry);
        
        try {
          const stats = await stat(fullPath);
          
          if (stats.isDirectory()) {
            await this.scanDirectory(fullPath);
          } else if (stats.isFile()) {
            await this.scanFile(fullPath);
          }
        } catch (error) {
          this.errors.push(`Error accessing ${fullPath}: ${error.message}`);
        }
      }
    } catch (error) {
      this.errors.push(`Error reading directory ${dirPath}: ${error.message}`);
    }
  }

  async scanFile(filePath) {
    try {
      const buffer = Buffer.alloc(CHUNK_SIZE);
      const file = await Bun.file(filePath);
      const arrayBuffer = await file.slice(0, CHUNK_SIZE).arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);

      const hasNonZeroBytes = bytes.some(byte => byte !== 0);

      if (hasNonZeroBytes) {
        this.goodFiles.push(filePath);
      } else {
        this.badFiles.push(filePath);
      }
    } catch (error) {
      this.errors.push(`Error reading file ${filePath}: ${error.message}`);
    }
  }

  printResults() {
    console.log('\n=== FILE SCAN RESULTS ===\n');
    
    console.log(`GOOD FILES (${this.goodFiles.length}) - contain non-zero bytes:`);
    if (this.goodFiles.length > 0) {
      this.goodFiles.forEach(file => console.log(`  ✓ ${file}`));
    } else {
      console.log('  (none)');
    }
    
    console.log(`\nBAD FILES (${this.badFiles.length}) - contain only zero bytes:`);
    if (this.badFiles.length > 0) {
      this.badFiles.forEach(file => console.log(`  ✗ ${file}`));
    } else {
      console.log('  (none)');
    }
    
    if (this.errors.length > 0) {
      console.log(`\nERRORS (${this.errors.length}):`);
      this.errors.forEach(error => console.log(`  ! ${error}`));
    }
    
    console.log(`\nSUMMARY: ${this.goodFiles.length} good, ${this.badFiles.length} bad, ${this.errors.length} errors`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.error('Usage: filescan <directory_path>');
    console.error('');
    console.error('Recursively scans files in the specified directory and identifies files');
    console.error('that contain only zero bytes (bad) vs files with non-zero content (good).');
    console.error('Reads up to 4KB from each file for analysis.');
    process.exit(1);
  }

  const scanPath = args[0];
  
  try {
    const stats = await stat(scanPath);
    if (!stats.isDirectory()) {
      console.error(`Error: ${scanPath} is not a directory`);
      process.exit(1);
    }
  } catch (error) {
    console.error(`Error: Cannot access ${scanPath}: ${error.message}`);
    process.exit(1);
  }

  console.log(`Scanning directory: ${scanPath}`);
  console.log('Reading first 4KB of each file...\n');

  const scanner = new FileScanner();
  await scanner.scanDirectory(scanPath);
  scanner.printResults();
}

main().catch(error => {
  console.error('Fatal error:', error.message);
  process.exit(1);
});