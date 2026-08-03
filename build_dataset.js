const { readdirSync, statSync, writeFileSync, mkdirSync, existsSync, readFileSync } = require('fs');
const { join, relative } = require('path');

const ROOT_DIR = '/workspace';
const OUTPUT_DIR = join(ROOT_DIR, 'all_project_txt');
const MAX_SIZE_BYTES = 180 * 1024;
const EXCLUDE_DIRS = ['node_modules', '.git', 'logs', 'data', 'all_project_txt'];
const EXCLUDE_FILES = ['package-lock.json'];
const ALLOWED_EXTS = ['.js', '.ts', '.json', '.md', '.yml', '.yaml', '.sh', '.bat'];

const GROUPS = {
  '01_core_config': ['src/core/', 'src/config/', 'src/utils/', 'src/cli/'],
  '02_agent_planning': ['src/agent/', 'src/planner/', 'src/skills/', 'src/decision/'],
  '03_features_engines': ['src/features/', 'src/combat/', 'src/survival/', 'src/redstone/', 'src/gathering/', 'src/bossfight/'],
  '04_social_learning': ['src/social/', 'src/learning/', 'src/humanity/', 'src/voice/', 'src/memory/'],
  '05_security_monitoring': ['src/security/', 'src/monitoring/', 'src/notifications/'],
  '06_economy_raids_multibot': ['src/economy/', 'src/raids/', 'src/multibot/', 'src/replay/'],
  '07_dashboard_ui': ['src/dashboard/', 'src/bot/'],
  '08_tests': ['tests/'],
  '09_root_docs': ['docs/', 'deploy/']
};

function isAllowedFile(filePath) {
  const fileName = filePath.split('/').pop();
  if (EXCLUDE_FILES.includes(fileName)) return false;
  if (fileName.endsWith('.db') || fileName.endsWith('.lock')) return false;
  
  const ext = '.' + fileName.split('.').pop();
  if (fileName === '.env.example') return true;
  return ALLOWED_EXTS.includes(ext);
}

function shouldExcludeDir(dirPath) {
  return EXCLUDE_DIRS.some(ex => dirPath.includes(ex));
}

function getAllFiles() {
  const files = [];
  function walk(dir) {
    if (shouldExcludeDir(dir)) return;
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.isFile() && isAllowedFile(fullPath)) {
          files.push(fullPath);
        }
      }
    } catch (e) {}
  }
  walk(ROOT_DIR);
  return files;
}

function getFileGroup(filePath) {
  const relPath = relative(ROOT_DIR, filePath);
  for (const [groupName, prefixes] of Object.entries(GROUPS)) {
    for (const prefix of prefixes) {
      if (relPath.startsWith(prefix)) return groupName;
    }
  }
  // Корневые файлы
  const hasSrc = relPath.includes('src/');
  const hasTests = relPath.includes('tests/');
  const hasDocs = relPath.includes('docs/') || relPath.includes('deploy/');
  
  if (!hasSrc && !hasTests && !hasDocs) {
    return '09_root_docs';
  }
  return '09_root_docs';
}

function splitIntoGroups(files) {
  const groups = {};
  for (const file of files) {
    const group = getFileGroup(file);
    if (!groups[group]) groups[group] = [];
    groups[group].push(file);
  }
  return groups;
}

console.log('🔍 Сканирование проекта...');
const allFiles = getAllFiles();
console.log(`✅ Найдено файлов: ${allFiles.length}`);

const groups = splitIntoGroups(allFiles);

if (!existsSync(OUTPUT_DIR)) {
  mkdirSync(OUTPUT_DIR);
}

let totalOutputFiles = 0;
let totalSize = 0;

for (const [groupName, files] of Object.entries(groups)) {
  if (files.length === 0) continue;
  
  let currentContent = '';
  let partNum = 1;
  let currentSize = 0;
  
  const fileList = files.map(f => relative(ROOT_DIR, f)).sort().join('\n');
  const header = `=== ГРУППА: ${groupName} ===\nФАЙЛОВ: ${files.length}\n\nСПИСОК ФАЙЛОВ:\n${fileList}\n\n`;
  
  for (const file of files) {
    try {
      const content = readFileSync(file, 'utf-8');
      const relPath = relative(ROOT_DIR, file);
      const fileStr = `===== FILE: ${relPath} =====\n${content}\n\n`;
      
      const fileSize = Buffer.byteLength(fileStr, 'utf8');
      
      if (currentSize + fileSize > MAX_SIZE_BYTES && currentContent.length > 0) {
        const fileName = `${groupName}_part${partNum}.txt`;
        const fullPath = join(OUTPUT_DIR, fileName);
        writeFileSync(fullPath, header + currentContent);
        
        const kb = (currentSize / 1024).toFixed(1);
        const tokens = Math.round(currentSize / 4);
        console.log(`  📄 ${fileName} - ${kb} KB (~${tokens.toLocaleString()} токенов)`);
        
        totalOutputFiles++;
        totalSize += currentSize;
        
        currentContent = fileStr;
        currentSize = fileSize;
        partNum++;
      } else {
        currentContent += fileStr;
        currentSize += fileSize;
      }
    } catch (e) {
      console.warn(`⚠️ Ошибка чтения ${file}: ${e.message}`);
    }
  }
  
  if (currentContent.length > 0) {
    const fileName = `${groupName}_part${partNum}.txt`;
    const fullPath = join(OUTPUT_DIR, fileName);
    writeFileSync(fullPath, header + currentContent);
    
    const kb = (currentSize / 1024).toFixed(1);
    const tokens = Math.round(currentSize / 4);
    console.log(`  📄 ${fileName} - ${kb} KB (~${tokens.toLocaleString()} токенов)`);
    
    totalOutputFiles++;
    totalSize += currentSize;
  }
}

console.log(`\n✅ ГОТОВО!`);
console.log(`📊 Всего выходных файлов: ${totalOutputFiles}`);
console.log(`📦 Общий размер: ${(totalSize / 1024).toFixed(1)} KB`);
console.log(`🧠 Примерно токенов: ~${Math.round(totalSize / 4).toLocaleString()}`);
console.log(`📂 Путь к папке: ${OUTPUT_DIR}`);
console.log(`\nФайлы готовы для загрузки в чат с ИИ!`);
