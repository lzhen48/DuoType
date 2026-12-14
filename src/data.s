.section .rdata,"dr"
.balign 8
.globl vocabulary
vocabulary:
.incbin "build/words.bin"
.balign 8
.globl local_lm
local_lm:
.incbin "build/local-lm.bin"
