#!/bin/sh
# Copies the parts that the Android app shares with Sagi on the computer: how times are understood, the picture and the font.
set -e; cd "$(dirname "$0")/.."; A=android/app/src/main/assets
{ echo "'use strict';"; echo "const When=(()=>{"; sed -n '/^ \/\/ ---- understanding times/,/^ const nice=/p' www/more.js; echo "return{when,tidy,nice}})();"; } > $A/when.js
cp www/marcellus.woff2 www/marcellus-LICENSE.txt www/mukta-400.woff2 www/mukta-600.woff2 www/mukta-LICENSE.txt $A/; cp -f www/sagi-logo.svg $A/
