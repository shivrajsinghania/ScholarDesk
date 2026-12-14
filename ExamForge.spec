# -*- mode: python ; coding: utf-8 -*-

import os
from PyInstaller.utils.hooks import collect_data_files, collect_submodules

block_cipher = None

# Only bundle read-only UI and icon assets; NEVER bundle database/ or config/
datas = [
    ("web", "web"),
    ("assets", "assets"),
]
datas += collect_data_files("certifi")
datas += collect_data_files("webview")

hiddenimports = [
    "backend",
    "backend.config",
    "backend.db",
    "backend.ai_engine",
    "backend.handler",
    "server",
] + collect_submodules("webview")

excludes = [
    "PIL",
    "Pillow",
    "matplotlib",
    "numpy",
    "pandas",
    "scipy",
    "torch",
    "torchvision",
    "torchaudio",
    "tensorflow",
    "cv2",
    "sklearn",
    "tkinter",
    "_tkinter",
    "pytest",
    "IPython",
    "jupyter",
    "notebook",
    "PyQt5",
    "PyQt6",
    "PySide2",
    "PySide6",
    "wx",
    "pydoc",
    "doctest",
    "unittest",
]

a = Analysis(
    ["python_files/main.py"],
    pathex=["."],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="ExamForge",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon="assets/app_icon.ico",
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name="ExamForge",
)
