param([string]$CompilerDir="compiler",[switch]$WithoutLM)
$ErrorActionPreference="Stop"
Set-Location (Split-Path $PSScriptRoot)
$env:ZIG_GLOBAL_CACHE_DIR="$pwd\zig-global"
$env:ZIG_LOCAL_CACHE_DIR="$pwd\zig-local"
$zig=Join-Path $CompilerDir "ziglang\zig.exe"
$flags=@()
if($WithoutLM){$flags+= '-DDUOTYPE_ABLATION'}
if(!(Test-Path $zig)){throw 'Set up ziglang 0.14.1 in compiler first.'}
if(!(Test-Path build\words.bin)){python src/lexicon.py}
python src/make_terms.py
if($LASTEXITCODE){throw 'Invalid slang data'}
Set-Content -Path src\frequent.h -Value ('L"'+(Get-Content src\frequent.txt -Raw).Trim()+'"') -Encoding ascii
foreach ($name in 'engine','keyboard'){
    & $zig cc @flags -target x86_64-windows-gnu -O2 -g0 -fno-exceptions -fno-rtti -Wno-dll-attribute-on-redeclaration -c "src/$name.cpp" -o "build/$name.obj"
    if($LASTEXITCODE){throw "Could not build $name"}
}
$source=(Get-Content src\data.s -Raw)+[Environment]::NewLine+'# '+(Get-FileHash build\words.bin).Hash+' '+(Get-FileHash build\local-lm.bin).Hash
Set-Content -Path build\data.s -Value $source -Encoding ascii
& $zig cc -target x86_64-windows-gnu -c build/data.s -o build/data.obj
if($LASTEXITCODE){throw 'Dictionary assembly failed'}
& $zig cc -target x86_64-windows-gnu -O2 -s -shared build/keyboard.obj build/engine.obj build/data.obj -o build/DuoType.dll -ladvapi32 -lole32 -loleaut32 -luuid -luser32 -lgdi32
if($LASTEXITCODE){throw 'Link failed'}
if(Test-Path src\DuoType.cs){ & .\src\app.ps1 }
