#pragma once
#include <windows.h>
const int MAXKEY=224, MAXOUT=100, OPTIONS=27;
int Preference(const wchar_t* name,int fallback);
struct Choices { wchar_t text[OPTIONS][MAXOUT]; };
int ContextLookup(const wchar_t* before,int start,int force,Choices* list,int memory);
struct Entry { int count; wchar_t kind, value[MAXOUT]; };
struct ScopeRow { DWORD token; DWORD hits; wchar_t word[25]; };
struct ScopeTable { ScopeRow rows[12]; };
struct ScopeEdit { DWORD token; ScopeTable prior; };
void PrepareScope(const wchar_t* before,int start,ScopeEdit& scope);
void SaveScope(const wchar_t* key,const wchar_t* word,const ScopeEdit& scope,bool undo);
extern "C" __declspec(dllexport) int Lookup(const wchar_t* key, int force, Choices* out, int useMemory);
extern "C" __declspec(dllexport) int CompleteWord(const wchar_t* prefix, wchar_t* key, wchar_t* value);
extern "C" __declspec(dllexport) void Learn(const wchar_t* key,const wchar_t* value,int amount,int explicitChoice);
bool ReadEntry(const wchar_t* key,Entry& entry);
bool isEnglishKey(const wchar_t* key);
void UndoChoice(const wchar_t* key,const wchar_t* value,const Entry& prior);
wchar_t mark(int key,bool shift);
bool extract(const wchar_t *before,int len,int &start,int useMemory=1);
