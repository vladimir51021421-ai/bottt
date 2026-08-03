import os
import json
from pathlib import Path
from datetime import datetime

# Конфигурация
ROOT_DIR = Path('/workspace')
OUTPUT_DIR = ROOT_DIR / 'all_project_txt'
MAX_FILE_SIZE_BYTES = 200 * 1024  # ~200KB на файл (примерно 50k токенов)

# Исключения
EXCLUDE_DIRS = {'node_modules', '.git', 'logs', 'data', '__pycache__', '.idea', '.vscode'}
EXCLUDE_FILES = {'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'}
EXCLUDE_EXTENSIONS = {'.db', '.sqlite', '.png', '.jpg', '.jpeg', '.gif', '.ico', '.exe', '.bin', '.lock'}
INCLUDE_EXTENSIONS = {'.js', '.ts', '.json', '.md', '.yml', '.yaml', '.sh', '.bat', '.env', '.example', '.txt', '.html', '.css'}

def should_include_file(filepath: Path) -> bool:
    """Проверка, должен ли файл быть включен"""
    # Проверка расширений
    if filepath.suffix.lower() in EXCLUDE_EXTENSIONS:
        return False
    
    # Проверка имени файла
    if filepath.name in EXCLUDE_FILES:
        return False
    
    # Проверка, что это не бинарный файл (простая эвристика)
    if filepath.suffix.lower() not in INCLUDE_EXTENSIONS and filepath.suffix != '':
        # Проверяем, можно ли прочитать как текст
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                f.read(1024)
        except:
            return False
    
    return True

def get_project_files():
    """Рекурсивный обход проекта и сбор файлов"""
    files = []
    
    for root, dirs, filenames in os.walk(ROOT_DIR):
        # Исключаем ненужные директории
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
        
        for filename in filenames:
            filepath = Path(root) / filename
            
            # Пропускаем файлы вне рабочей директории
            if not str(filepath).startswith(str(ROOT_DIR)):
                continue
                
            # Пропускаем output директорию
            if 'all_project_txt' in str(filepath):
                continue
            
            if should_include_file(filepath):
                files.append(filepath)
    
    return sorted(files)

def group_files(files):
    """Группировка файлов по логическим модулям"""
    groups = {
        '01_core_config': [],
        '02_agent_planning': [],
        '03_features_engines': [],
        '04_social_learning': [],
        '05_security_monitoring': [],
        '06_economy_raids_multibot': [],
        '07_dashboard_ui': [],
        '08_bot_modules': [],
        '09_tests': [],
        '10_root_docs': []
    }
    
    for filepath in files:
        rel_path = str(filepath.relative_to(ROOT_DIR))
        
        if rel_path.startswith('src/core/') or rel_path.startswith('src/config/') or rel_path.startswith('src/utils/'):
            groups['01_core_config'].append(filepath)
        elif rel_path.startswith('src/agent/') or rel_path.startswith('src/planner/') or rel_path.startswith('src/skills/'):
            groups['02_agent_planning'].append(filepath)
        elif rel_path.startswith('src/features/') or rel_path.startswith('src/combat/') or rel_path.startswith('src/survival/') or rel_path.startswith('src/redstone/'):
            groups['03_features_engines'].append(filepath)
        elif rel_path.startswith('src/social/') or rel_path.startswith('src/learning/') or rel_path.startswith('src/humanity/') or rel_path.startswith('src/voice/'):
            groups['04_social_learning'].append(filepath)
        elif rel_path.startswith('src/security/') or rel_path.startswith('src/notifications/') or rel_path.startswith('src/monitoring/') or rel_path.startswith('src/system/'):
            groups['05_security_monitoring'].append(filepath)
        elif rel_path.startswith('src/economy/') or rel_path.startswith('src/raids/') or rel_path.startswith('src/multibot/') or rel_path.startswith('src/replay/'):
            groups['06_economy_raids_multibot'].append(filepath)
        elif rel_path.startswith('src/dashboard/') or rel_path.startswith('src/cli/') or rel_path.startswith('tools/'):
            groups['07_dashboard_ui'].append(filepath)
        elif rel_path.startswith('src/bot/'):
            groups['08_bot_modules'].append(filepath)
        elif rel_path.startswith('tests/') or rel_path.startswith('test/'):
            groups['09_tests'].append(filepath)
        else:
            # Корневые файлы, docs, deploy, etc.
            groups['10_root_docs'].append(filepath)
    
    return groups

def split_group_into_parts(group_name, files, max_size=MAX_FILE_SIZE_BYTES):
    """Разбиение группы на части если она слишком большая"""
    parts = []
    current_part = []
    current_size = 0
    
    for filepath in files:
        try:
            file_size = filepath.stat().st_size
            content = filepath.read_text(encoding='utf-8')
            content_size = len(content.encode('utf-8'))
        except Exception as e:
            print(f"⚠️  Warning: Cannot read {filepath}: {e}")
            continue
        
        # Если один файл больше максимума, добавляем его отдельно
        if content_size > max_size:
            if current_part:
                parts.append((current_part[:], current_size))
                current_part = []
                current_size = 0
            parts.append(([filepath], content_size))
            continue
        
        # Если добавление файла превысит лимит, сохраняем текущую часть
        if current_size + content_size > max_size and current_part:
            parts.append((current_part[:], current_size))
            current_part = []
            current_size = 0
        
        current_part.append(filepath)
        current_size += content_size
    
    # Добавляем оставшуюся часть
    if current_part:
        parts.append((current_part, current_size))
    
    return parts

def create_output_file(output_path, files):
    """Создание выходного файла с содержимым"""
    with open(output_path, 'w', encoding='utf-8') as f:
        # Дерево файлов
        f.write("=" * 80 + "\n")
        f.write(f"DIGITAL FARMER PROJECT - GROUP\n")
        f.write(f"Generated: {datetime.now().isoformat()}\n")
        f.write(f"Files in this group: {len(files)}\n")
        f.write("=" * 80 + "\n\n")
        
        f.write("📁 FILE TREE:\n")
        f.write("-" * 40 + "\n")
        for filepath in files:
            rel_path = filepath.relative_to(ROOT_DIR)
            f.write(f"  {rel_path}\n")
        f.write("\n")
        
        f.write("=" * 80 + "\n")
        f.write("📄 FILE CONTENTS:\n")
        f.write("=" * 80 + "\n\n")
        
        total_chars = 0
        for filepath in files:
            try:
                content = filepath.read_text(encoding='utf-8')
                rel_path = filepath.relative_to(ROOT_DIR)
                
                f.write(f"\n{'='*60}\n")
                f.write(f"===== FILE: {rel_path} =====\n")
                f.write(f"{'='*60}\n\n")
                f.write(content)
                f.write("\n\n")
                
                total_chars += len(content)
            except Exception as e:
                f.write(f"\n⚠️  Error reading {filepath}: {e}\n\n")
        
        f.write("\n" + "=" * 80 + "\n")
        f.write(f"END OF GROUP - Total characters: {total_chars:,}\n")
        f.write(f"Estimated tokens: ~{total_chars // 4:,}\n")
        f.write("=" * 80 + "\n")
    
    return total_chars

def main():
    print("🚀 Starting project collection...")
    
    # Создаем output директорию
    OUTPUT_DIR.mkdir(exist_ok=True)
    
    # Собираем файлы
    print("📂 Scanning project files...")
    all_files = get_project_files()
    print(f"   Found {len(all_files)} files")
    
    # Группируем
    print("🗂️  Grouping files...")
    groups = group_files(all_files)
    
    # Создаем выходные файлы
    print("📝 Creating output files...")
    created_files = []
    
    for group_name, files in groups.items():
        if not files:
            continue
        
        # Разбиваем на части если нужно
        parts = split_group_into_parts(group_name, files)
        
        for part_idx, (part_files, part_size) in enumerate(parts, 1):
            if len(parts) == 1:
                output_filename = f"{group_name}_part1.txt"
            else:
                output_filename = f"{group_name}_part{part_idx}.txt"
            
            output_path = OUTPUT_DIR / output_filename
            total_chars = create_output_file(output_path, part_files)
            
            file_size = output_path.stat().st_size
            estimated_tokens = total_chars // 4
            
            created_files.append({
                'name': output_filename,
                'size_kb': round(file_size / 1024, 1),
                'chars': total_chars,
                'tokens': estimated_tokens,
                'files_count': len(part_files)
            })
            
            print(f"   ✅ Created: {output_filename} ({file_size/1024:.1f} KB, ~{estimated_tokens:,} tokens, {len(part_files)} files)")
    
    # Итоговый отчет
    print("\n" + "=" * 60)
    print("📊 SUMMARY:")
    print("=" * 60)
    total_size = sum(f['size_kb'] for f in created_files)
    total_tokens = sum(f['tokens'] for f in created_files)
    total_files = sum(f['files_count'] for f in created_files)
    
    print(f"Total files created: {len(created_files)}")
    print(f"Total source files: {total_files}")
    print(f"Total size: {total_size:.1f} KB")
    print(f"Estimated total tokens: ~{total_tokens:,}")
    print("\nOutput directory:", OUTPUT_DIR)
    print("=" * 60)
    
    # Сохраняем манифест
    manifest_path = OUTPUT_DIR / 'MANIFEST.json'
    with open(manifest_path, 'w', encoding='utf-8') as f:
        json.dump({
            'generated_at': datetime.now().isoformat(),
            'total_files': len(created_files),
            'total_source_files': total_files,
            'total_size_kb': total_size,
            'estimated_total_tokens': total_tokens,
            'files': created_files
        }, f, indent=2)
    
    print(f"\n📋 Manifest saved to: {manifest_path}")

if __name__ == '__main__':
    main()
