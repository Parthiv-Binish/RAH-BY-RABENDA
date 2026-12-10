FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8090
WORKDIR /srv/notifications
COPY server.py ./server.py
RUN useradd --system --uid 10001 notifications && chown -R notifications:notifications /srv/notifications
USER notifications
EXPOSE 8090
CMD ["python", "server.py"]
