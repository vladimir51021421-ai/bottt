import { readdir, readFile, writeFile, mkdir, stat } from 'fs/promises';
import { join, relative, sep } from 'path';
import { existsSync } from 'fs';

const ROOT = '/workspace';
const OUTPUT_DIR = join(ROOT, 'all_project_txt');
const EXCLUDE_DIRS = ['node_modules', '.git', 'logs', 'data', 'all_project_txt'];
const EXCLUDE_FILES = ['package-lock.json'];
const ALLOWED_EXTENSIONS = ['.js', '.ts', '.json', '.md', '.yml', '.yaml', '.sh', '.bat', '.env', '.example', '.txt', '.html', '.css'];
const MAX_SIZE_BYTES = 180 * 1024; // ~180KB per file (safe for 40-50k tokens)

// Группы файлов по структуре проекта
const GROUPS = {
  '01_core_config': ['src/core', 'src/config', 'src/utils'],
  '02_agent_planning': ['src/agent', 'src/planner', 'src/skills'],
  '03_features_engines': ['src/features', 'src/combat', 'src/survival', 'src/redstone'],
  '04_social_learning': ['src/social', 'src/learning', 'src/humanity', 'src/voice'],
  '05_security_monitoring': ['src/security', 'src/monitoring', 'src/notifications'],
  '06_economy_raids_multibot': ['src/economy', 'src/raids', 'src/multibot', 'src/replay'],
  '07_dashboard_ui': ['src/dashboard', 'src/cli'],
  '08_bot_modules': ['src/bot'],
  '09_tests': ['tests'],
  '10_root_docs': ['root_files'] // package.json, README.md и т.д.
};

async function getAllFiles(dir, fileList = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    const relPath = relative(ROOT, fullPath);
    
    // Пропускаем исключенные директории
    if (entry.isDirectory()) {
      if (EXCLUDE_DIRS.some(ex => relPath.startsWith(ex + sep) || relPath === ex)) {
        continue;
      }
      await getAllFiles(fullPath, fileList);
    } else if (entry.isFile()) {
      // Проверяем расширение
      const ext = '.' + entry.name.split('.').pop();
      const isAllowedExt = ALLOWED_EXTENSIONS.some(allExt => entry.name.endsWith(allExt) || ext === allExt);
      
      // Проверяем бинарные файлы по расширению
      const binaryExts = ['.db', '.lock', '.png', '.jpg', '.jpeg', '.gif', '.ico', '.zip', '.tar', '.gz'];
      const isBinary = binaryExts.some(be => entry.name.endsWith(be));
      
      if (isAllowedExt && !isBinary && !EXCLUDE_FILES.includes(entry.name)) {
        fileList.push(fullPath);
      }
    }
  }
  return fileList;
}

function getFileGroup(filePath) {
  const relPath = relative(ROOT, filePath);
  
  // Корневые файлы
  if (!relPath.includes(sep) || relPath.split(sep).length === 1) {
    return '10_root_docs';
  }
  
  // Ищем группу по префиксу пути
  for (const [groupName, prefixes] of Object.entries(GROUPS)) {
    if (prefixes.includes('root_files')) continue;
    
    for (const prefix of prefixes) {
      if (relPath.startsWith(prefix.replace('/', sep))) {
        return groupName;
      }
    }
  }
  
  return '10_root_docs'; // По умолчанию
}

async function readFileSync(path) {
  try {
    const content = await readFile(path, 'utf8');
    return content;
  } catch (e) {
    console.warn(`Could not read ${path}: ${e.message}`);
    return '';
  }
}

async function main() {
  console.log('Scanning project files...');
  const allFiles = await getAllFiles(ROOT);
  console.log(`Found ${allFiles} text files`);
  
  // Распределяем файлы по группам
  const groupedFiles = {};
  for (const file of allFiles) {
    const group = getFileGroup(file);
    if (!groupedFiles[group]) groupedFiles[group] = [];
    groupedFiles[group].push(file);
  }
  
  // Если файл слишком большой, разбиваем его на части
  let outputFiles = [];
  
  for (const [groupName, files] of Object.entries(groupedFiles)) {
    let currentContent = '';
    let currentFiles = [];
    let partIndex = 1;
    
    for (const file of files) {
      const content = await readFileSync(file);
      const relPath = relative(ROOT, file);
      const fileHeader = `\n===== FILE: ${relPath} =====\n`;
      const newSection = fileHeader + content + '\n';
      
      if (currentContent.length + newSection.length > MAX_SIZE_BYTES) {
        // Сохраняем текущую часть
        const outputName = `${groupName}_part${partIndex}.txt`;
        const outputPath = join(OUTPUT_DIR, outputName);
        
        const tree = currentFiles.map(f => relative(ROOT, f)).join('\n');
        const finalContent = `FILES TREE:\n${tree}\n\n${currentContent}`;
        
        await writeFile(outputPath, finalContent);
        outputFiles.push({ name: outputName, size: finalContent.length });
        
        // Начинаем новую часть
        currentContent = newSection;
        currentFiles = [file];
        partIndex++;
      } else {
        currentContent += newSection;
        currentFiles.push(file);
      }
    }
    
    // Сохраняем последнюю часть
    if (currentContent.length > 0) {
      const outputName = `${groupName}_part${partIndex}.txt`;
      const outputPath = join(OUTPUT_DIR, outputName);
      
      const tree = currentFiles.map(f => relative(ROOT, f)).join('\n');
      const finalContent = `FILES TREE:\n${tree}\n\n${currentContent}`;
      
      await writeFile(outputPath, finalContent);
      outputFiles.push({ name: outputName, size: finalContent.length });
    }
  }
  
  // Вывод статистики
  console.log('\n=== CREATED FILES ===');
  let totalSize = 0;
  let totalTokens = 0;
  
  for (const file of outputFiles.sort((a, b) => a.name.localeCompare(b.name))) {
    const sizeKB = (file.size / 1024).toFixed(2);
    const estTokens = Math.round(file.size / 4);
    totalSize += file.size;
    totalTokens += estTokens;
    console.log(`${file.name}: ${sizeKB} KB (~${estTokens.toLocaleString()} tokens)`);
  }
  
  console.log('\n=== TOTAL ===');
  console.log(`Total size: ${(totalSize / 1024).toFixed(2)} KB`);
  console.log(`Estimated total tokens: ${totalTokens.toLocaleString()}`);
  console.log(`\nFiles saved to: ${OUTPUT_DIR}`);
}

main().catch(console.error);
