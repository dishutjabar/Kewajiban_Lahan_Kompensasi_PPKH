"""Inspect the Pertek XLSX database."""
import sys
sys.path.insert(0, '.')

# We need openpyxl or xlrd. Let's try openpyxl
try:
    from openpyxl import load_workbook
    wb = load_workbook("SHP_Pertek_232425_Database.xlsx", read_only=True, data_only=True)
    print("Sheets:", wb.sheetnames)
    for sn in wb.sheetnames:
        ws = wb[sn]
        rows = list(ws.iter_rows(max_row=5, values_only=True))
        print(f"\n--- Sheet: {sn} ---")
        for i, row in enumerate(rows):
            print(f"Row {i+1}: {row}")
    wb.close()
except ImportError:
    print("openpyxl not found, trying xlrd...")
    import subprocess
    subprocess.run([sys.executable, '-m', 'pip', 'install', 'openpyxl', '--quiet'])
    from openpyxl import load_workbook
    wb = load_workbook("SHP_Pertek_232425_Database.xlsx", read_only=True, data_only=True)
    print("Sheets:", wb.sheetnames)
    for sn in wb.sheetnames:
        ws = wb[sn]
        rows = list(ws.iter_rows(max_row=5, values_only=True))
        print(f"\n--- Sheet: {sn} ---")
        for i, row in enumerate(rows):
            print(f"Row {i+1}: {row}")
    wb.close()
