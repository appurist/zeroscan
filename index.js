#!/usr/bin/env bun

import { readdir, stat, readFile, rename, unlink } from 'fs/promises';
import { join, extname } from 'path';

const CHUNK_SIZE = 4 * 1024; // 4KB

class FileScanner {
  constructor(renameMode = false, zeroOnlyMode = false, deleteMode = false) {
    this.renameMode = renameMode;
    this.zeroOnlyMode = zeroOnlyMode;
    this.deleteMode = deleteMode;
    this.goodCount = 0;
    this.badCount = 0;
    this.renamedCount = 0;
    this.deletedCount = 0;
    this.errorCount = 0;
    this.scannedCount = 0;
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
        this.goodCount++;
        // Show good files only in normal mode (no -r or -z)
        if (!this.renameMode && !this.zeroOnlyMode) {
          console.log(`  ✓ ${filePath}`);
        }
      } else {
        this.badCount++;
        
        if (this.renameMode) {
          const renamed = await this.renameBadFile(filePath);
          if (renamed) {
            console.log(`  ✗ ${filePath} → ${renamed}`);
          }
        } else if (this.deleteMode) {
          const deleted = await this.deleteBadFile(filePath);
          if (deleted) {
            console.log(`  ✗ ${filePath} [DELETED]`);
          }
        } else if (this.zeroOnlyMode) {
          console.log(`  ✗ ${filePath}`);
        }
      }
    } catch (error) {
      this.errorCount++;
      console.log(`  ! Error reading ${filePath}: ${error.message}`);
    }
    
    this.scannedCount++;
    if (this.scannedCount % 100 === 0) {
      process.stderr.write(`[Progress] Scanned ${this.scannedCount} files: ${this.goodCount} good, ${this.badCount} bad, ${this.errorCount} errors\n`);
    }
  }

  async renameBadFile(filePath) {
    try {
      // Skip if already has .bad extension
      if (filePath.endsWith('.bad')) {
        return null;
      }
      
      const newPath = filePath + '.bad';
      
      await rename(filePath, newPath);
      this.renamedCount++;
      return newPath;
    } catch (error) {
      this.errorCount++;
      console.log(`  ! Error renaming ${filePath}: ${error.message}`);
      return null;
    }
  }

  async deleteBadFile(filePath) {
    try {
      await unlink(filePath);
      this.deletedCount++;
      return true;
    } catch (error) {
      this.errorCount++;
      console.log(`  ! Error deleting ${filePath}: ${error.message}`);
      return false;
    }
  }

  printResults() {
    console.log(`\n=== SCAN COMPLETE ===`);
    console.log(`SUMMARY: ${this.goodCount} good, ${this.badCount} bad, ${this.errorCount} errors`);
    if (this.renameMode && this.renamedCount > 0) {
      console.log(`Renamed: ${this.renamedCount} files`);
    }
    if (this.deleteMode && this.deletedCount > 0) {
      console.log(`Deleted: ${this.deletedCount} files`);
    }
  }
}

function showHelp() {
  console.log('zeroscan - Zero-byte file scanner and processor');
  console.log('');
  console.log('Usage: zeroscan [-r|-z|-d|-h|-?] <directory_path>');
  console.log('');
  console.log('Recursively scans files in the specified directory and identifies files');
  console.log('that contain only zero bytes (bad) vs files with non-zero content (good).');
  console.log('Reads up to 4KB from each file for analysis.');
  console.log('');
  console.log('Options:');
  console.log('  -r    Rename bad files by adding .bad extension and show only bad files');
  console.log('  -z    Show only bad files without renaming them');
  console.log('  -d    Delete bad files and show only bad files');
  console.log('  -h    Show this help message');
  console.log('  -?    Show this help message');
  console.log('');
  console.log('Examples:');
  console.log('  zeroscan .              # Scan current directory, show good files');
  console.log('  zeroscan -z /path       # Show only zero-byte files');
  console.log('  zeroscan -r /path       # Rename zero-byte files with .bad extension');
  console.log('  zeroscan -d /path       # Delete zero-byte files');
}

async function main() {
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    showHelp();
    process.exit(1);
  }

  // Handle help options
  if (args[0] === '-h' || args[0] === '-?' || args[0] === '--help') {
    showHelp();
    process.exit(0);
  }
  
  let renameMode = false;
  let zeroOnlyMode = false;
  let deleteMode = false;
  let scanPath;
  
  if (args[0] === '-r') {
    renameMode = true;
    scanPath = args[1];
    
    if (!scanPath) {
      console.error('Error: Directory path required when using -r option');
      process.exit(1);
    }
  } else if (args[0] === '-z') {
    zeroOnlyMode = true;
    scanPath = args[1];
    
    if (!scanPath) {
      console.error('Error: Directory path required when using -z option');
      process.exit(1);
    }
  } else if (args[0] === '-d') {
    deleteMode = true;
    scanPath = args[1];
    
    if (!scanPath) {
      console.error('Error: Directory path required when using -d option');
      process.exit(1);
    }
  } else {
    scanPath = args[0];
  }
  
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
  if (renameMode) {
    console.log('BAD FILES (renaming with .bad extension):');
  } else if (deleteMode) {
    console.log('BAD FILES (deleting):');
  } else if (zeroOnlyMode) {
    console.log('BAD FILES (zero bytes only):');
  } else {
    console.log('GOOD FILES (contain non-zero bytes):');
  }

  const scanner = new FileScanner(renameMode, zeroOnlyMode, deleteMode);
  await scanner.scanDirectory(scanPath);
  scanner.printResults();
}

main().catch(error => {
  console.error('Fatal error:', error.message);
  process.exit(1);
});