# 读一个 exe 内嵌的清单（manifest）里要求的运行权限级别，只读。
# 安装程序默认装进 Program Files，需要管理员权限：清单里应当是 requireAdministrator。
# 用法：python -I -X utf8 exe_manifest.py <exe 路径>
import ctypes
import re
import sys
from ctypes import wintypes

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
k32.LoadLibraryExW.argtypes = (wintypes.LPCWSTR, wintypes.HANDLE, wintypes.DWORD)
k32.LoadLibraryExW.restype = wintypes.HMODULE
k32.FindResourceW.argtypes = (wintypes.HMODULE, ctypes.c_void_p, ctypes.c_void_p)
k32.FindResourceW.restype = ctypes.c_void_p
k32.SizeofResource.argtypes = (wintypes.HMODULE, ctypes.c_void_p)
k32.SizeofResource.restype = wintypes.DWORD
k32.LoadResource.argtypes = (wintypes.HMODULE, ctypes.c_void_p)
k32.LoadResource.restype = wintypes.HGLOBAL
k32.LockResource.argtypes = (wintypes.HGLOBAL,)
k32.LockResource.restype = ctypes.c_void_p
k32.FreeLibrary.argtypes = (wintypes.HMODULE,)

LOAD_LIBRARY_AS_DATAFILE = 0x00000002
RT_MANIFEST = 24  # MAKEINTRESOURCE(24)
h = k32.LoadLibraryExW(sys.argv[1], None, LOAD_LIBRARY_AS_DATAFILE)
if not h:
    print("ERROR LoadLibraryEx", ctypes.get_last_error())
    sys.exit(1)
try:
    hrsrc = k32.FindResourceW(h, ctypes.c_void_p(1), ctypes.c_void_p(RT_MANIFEST))  # 资源 id 1：程序自己的清单
    if not hrsrc:
        print("NO_MANIFEST")
        sys.exit(1)
    size = k32.SizeofResource(h, hrsrc)
    hg = k32.LoadResource(h, hrsrc)
    p = k32.LockResource(hg)
    text = ctypes.string_at(p, size).decode("utf-8", "replace")
finally:
    k32.FreeLibrary(h)
m = re.search(r"<requestedExecutionLevel[^>]*\blevel\s*=\s*\"(\w+)\"", text)
ident = re.search(r'<assemblyIdentity[^>]*\bversion\s*=\s*"([^"]+)"', text)
print("executionLevel=" + (m.group(1) if m else "(none)"))
print("manifestVersion=" + (ident.group(1) if ident else "?"))
print("manifestBytes=" + str(len(text)))
