@echo off
echo Iniciando FinancePro API...
cd /d "c:\Users\joaov\Documents\sistema financeiro\financepro\server"
pm2 resurrect
echo Servidor iniciado! Pode fechar esta janela.
timeout /t 3
