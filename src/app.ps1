$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
$fx="$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319"
& "$fx\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /out:build\DuoType.exe /resource:build\DuoType.dll,keyboard /resource:src\Main.xaml,ui "/r:$fx\WPF\PresentationFramework.dll" "/r:$fx\WPF\PresentationCore.dll" "/r:$fx\WPF\WindowsBase.dll" "/r:$fx\System.Xaml.dll" /r:System.Runtime.Serialization.dll src\DuoType.cs src\CloudTerms.cs src\EditorTests.cs
if($LASTEXITCODE){throw 'App build failed'}

